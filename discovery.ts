/**
 * Live model discovery and per-account entitlement probing for AWS Bedrock Mantle.
 *
 *  1. `GET {root}/v1/models` lists all models published in the active region.
 *  2. `GET {root}/v1/models/{id}` checks true per-account availability
 *     (`status === "available"` vs `"unavailable"` with `status_reason`).
 *  3. Verified available IDs are recorded into the `GrantStore` for `(key, root)`.
 *  4. Only IDs absent from the curated `CATALOG_BY_ID` are emitted as overlay
 *     models — curated models keep their exact AWS pricing, limits, and routes.
 */

import type { RefreshModelsContext } from "@earendil-works/pi-ai";
import { CATALOG_BY_ID } from "./catalog.ts";
import type { GrantStore } from "./grants.ts";
import {
  type MantleModel,
  normalizeGatewayRoot,
  PROVIDER_ID,
  unknownIdToModel,
} from "./models.ts";

interface ModelsListResponse {
  data?: unknown[];
}

export interface MantleModelListing {
  id?: unknown;
  status?: unknown;
  status_reason?: unknown;
}

const EXCLUDED_NON_CHAT =
  /(embed|embedding|rerank|whisper|transcribe|translate|tts|-audio|audio-|realtime|speech-|image-gen|titan-embed|marengo|pegasus)/i;

export const SKIP_MODEL_IDS = new Set<string>([]);

export function parseListedModels(payload: unknown): Array<{ id: string; listedAvailable: boolean }> {
  if (typeof payload !== "object" || payload === null) return [];
  const data = (payload as ModelsListResponse).data;
  if (!Array.isArray(data)) return [];
  const out: Array<{ id: string; listedAvailable: boolean }> = [];
  const seen = new Set<string>();
  for (const raw of data) {
    if (typeof raw !== "object" || raw === null) continue;
    const entry = raw as MantleModelListing;
    if (typeof entry.id !== "string") continue;
    const id = entry.id.trim();
    if (!id || seen.has(id)) continue;
    if (SKIP_MODEL_IDS.has(id) || EXCLUDED_NON_CHAT.test(id)) continue;
    seen.add(id);
    out.push({
      id,
      listedAvailable: entry.status === undefined || entry.status === "available",
    });
  }
  return out;
}

export function buildOverlay(
  availableIds: readonly string[],
  gatewayRoot: string,
  known: ReadonlySet<string> = new Set(CATALOG_BY_ID.keys()),
  providerId: string = PROVIDER_ID,
): MantleModel[] {
  const root = normalizeGatewayRoot(gatewayRoot);
  return availableIds
    .filter((id) => !known.has(id) && !SKIP_MODEL_IDS.has(id))
    .map((id) => unknownIdToModel(id, root, providerId));
}

export function resolveRefreshRoot(context: RefreshModelsContext, fallbackRoot: string): string {
  const configured = context.baseUrl?.trim();
  return configured ? normalizeGatewayRoot(configured) : normalizeGatewayRoot(fallbackRoot);
}

const DEFAULT_KEY_ENV_VARS = ["AWS_BEARER_TOKEN_BEDROCK", "BEDROCK_MANTLE_API_KEY"] as const;

export interface DiscoveryOptions {
  providerId?: string;
  envVars?: readonly string[];
  readFallbackKey?: () => string | undefined;
}

function resolveKey(
  context: RefreshModelsContext,
  envVars: readonly string[] = DEFAULT_KEY_ENV_VARS,
  readFallbackKey?: () => string | undefined,
): string | undefined {
  const stored = context.credential;
  if (stored?.type === "api_key" && typeof stored.key === "string" && stored.key.trim()) {
    return stored.key.trim();
  }
  if (typeof process !== "undefined") {
    for (const name of envVars) {
      const value = process.env?.[name]?.trim();
      if (value) return value;
    }
  }
  const fallback = readFallbackKey?.()?.trim();
  return fallback || undefined;
}

async function runPool<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const lanes = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (true) {
        const index = cursor++;
        if (index >= items.length) return;
        results[index] = await worker(items[index]);
      }
    }),
  );
  return results;
}

export interface EntitlementCheckResult {
  listedIds: string[];
  availableIds: string[];
  unavailableIds: string[];
}

export async function resolveEntitlements(
  listed: readonly { id: string; listedAvailable: boolean }[],
  gatewayRoot: string,
  apiKey: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
  concurrency = 12,
): Promise<EntitlementCheckResult> {
  const root = normalizeGatewayRoot(gatewayRoot);
  const availableIds: string[] = [];
  const unavailableIds: string[] = [];

  const statuses = await runPool(listed, concurrency, async (item) => {
    try {
      const res = await fetchImpl(`${root}/v1/models/${encodeURIComponent(item.id)}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal,
      });
      if (res.status === 403 || res.status === 404) return false;
      if (!res.ok) return item.listedAvailable;
      const body = (await res.json()) as { status?: unknown };
      if (typeof body?.status === "string") {
        return body.status === "available";
      }
      return item.listedAvailable;
    } catch {
      return item.listedAvailable;
    }
  });

  for (let i = 0; i < listed.length; i++) {
    if (statuses[i]) availableIds.push(listed[i].id);
    else unavailableIds.push(listed[i].id);
  }

  return {
    listedIds: listed.map((item) => item.id),
    availableIds,
    unavailableIds,
  };
}

/**
 * `fetchModels` implementation. Never throws: `[]` leaves the baseline catalog
 * untouched when offline or unauthenticated.
 */
export async function fetchMantleModels(
  gatewayRoot: string,
  context: RefreshModelsContext,
  timeoutMs = 12_000,
  grants?: GrantStore,
  fetchImpl: typeof fetch = fetch,
  options?: DiscoveryOptions,
): Promise<MantleModel[]> {
  if (!context.allowNetwork || context.signal.aborted) return [];
  const key = resolveKey(context, options?.envVars, options?.readFallbackKey);
  if (!key) return [];
  const root = resolveRefreshRoot(context, gatewayRoot);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  context.signal.addEventListener("abort", onAbort, { once: true });

  try {
    const response = await fetchImpl(`${root}/v1/models`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const payload = await response.json();
    const listed = parseListedModels(payload);
    if (listed.length === 0) {
      grants?.record(key, root, []);
      return [];
    }
    const { availableIds } = await resolveEntitlements(
      listed,
      root,
      key,
      controller.signal,
      fetchImpl,
    );
    grants?.record(key, root, availableIds);
    return buildOverlay(
      availableIds,
      root,
      undefined,
      options?.providerId ?? PROVIDER_ID,
    );
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    context.signal.removeEventListener("abort", onAbort);
  }
}

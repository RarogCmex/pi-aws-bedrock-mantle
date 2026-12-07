/**
 * Per-(key, gatewayRoot) entitlement cache.
 *
 * AWS Bedrock Mantle exposes `GET /v1/models` with all regional models marked
 * `available` in the list, while `GET /v1/models/{id}` reveals per-account
 * entitlement (`status: "available"` vs `"unavailable"` for gated Anthropic /
 * closed-weight OpenAI models). Furthermore, model availability varies by AWS
 * region (e.g. `xai.grok-4.6` in `us-west-2` vs `us-east-1`).
 *
 * Because pi's `filterModels` and `getModels()` are synchronous, async discovery
 * and `/login` probes record the verified `available` IDs here, keyed by a
 * non-reversible SHA-256 fingerprint of the API key plus the normalized gateway
 * root URL. Raw API keys never touch disk.
 *
 * Failure rule:
 *  - Record exists -> only models in the recorded `ids` set are exposed.
 *  - No record     -> optimistic pass-through (shows the full curated catalog).
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { normalizeGatewayRoot } from "./models.ts";

export interface GrantsRecord {
  ids: string[];
  at: number;
}

export interface GrantStore {
  lookup(apiKey: string, gatewayRoot: string): GrantsRecord | undefined;
  record(apiKey: string, gatewayRoot: string, ids: readonly string[]): void;
}

export function keyFingerprint(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex").slice(0, 32);
}

export function grantScopeKey(apiKey: string, gatewayRoot: string): string {
  return `${keyFingerprint(apiKey)}@${normalizeGatewayRoot(gatewayRoot)}`;
}

export function createMemoryGrantStore(): GrantStore {
  const byScope = new Map<string, GrantsRecord>();
  return {
    lookup: (apiKey, gatewayRoot) => byScope.get(grantScopeKey(apiKey, gatewayRoot)),
    record: (apiKey, gatewayRoot, ids) => {
      byScope.set(grantScopeKey(apiKey, gatewayRoot), { ids: [...ids], at: Date.now() });
    },
  };
}

export const MAX_CACHED_SCOPES = 16;

interface FileRecord {
  ids?: unknown;
  at?: unknown;
}

function parseRecords(raw: string): Map<string, GrantsRecord> {
  const out = new Map<string, GrantsRecord>();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  const scopes = (parsed as { scopes?: unknown })?.scopes;
  if (typeof scopes !== "object" || scopes === null) return out;
  for (const [scopeKey, value] of Object.entries(scopes as Record<string, FileRecord>)) {
    if (typeof value !== "object" || value === null) continue;
    if (!Array.isArray(value.ids)) continue;
    const ids = value.ids.filter((id): id is string => typeof id === "string");
    const at = typeof value.at === "number" ? value.at : 0;
    out.set(scopeKey, { ids, at });
  }
  return out;
}

export function createFileGrantStore(filePath: string): GrantStore {
  let byScope = new Map<string, GrantsRecord>();
  try {
    byScope = parseRecords(readFileSync(filePath, "utf8"));
  } catch {
    /* fresh install or corrupt cache -> start empty */
  }

  const persist = (): void => {
    try {
      while (byScope.size > MAX_CACHED_SCOPES) {
        let oldestKey: string | undefined;
        let oldestAt = Infinity;
        for (const [k, v] of byScope) {
          if (v.at < oldestAt) {
            oldestAt = v.at;
            oldestKey = k;
          }
        }
        if (oldestKey === undefined) break;
        byScope.delete(oldestKey);
      }
      mkdirSync(dirname(filePath), { recursive: true });
      const payload = JSON.stringify({ version: 1, scopes: Object.fromEntries(byScope) }, null, 2);
      const tmp = `${filePath}.${process.pid}.tmp`;
      writeFileSync(tmp, payload, { encoding: "utf8", mode: 0o600 });
      renameSync(tmp, filePath);
    } catch {
      /* best-effort persistence: never fail extension load or refresh */
    }
  };

  return {
    lookup: (apiKey, gatewayRoot) => byScope.get(grantScopeKey(apiKey, gatewayRoot)),
    record: (apiKey, gatewayRoot, ids) => {
      byScope.set(grantScopeKey(apiKey, gatewayRoot), { ids: [...ids], at: Date.now() });
      persist();
    },
  };
}

export function filterModelsByGrants<T extends { id: string }>(
  models: readonly T[],
  apiKey: string | undefined,
  gatewayRoot: string,
  grants?: GrantStore,
): T[] {
  if (!apiKey || !grants) return [...models];
  const record = grants.lookup(apiKey, gatewayRoot);
  if (!record) return [...models];
  const allowed = new Set(record.ids);
  return models.filter((m) => allowed.has(m.id));
}

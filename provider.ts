/**
 * AWS Bedrock Mantle provider assembly.
 *
 * Pure pi-ai core imports only: compat adapters (`openAICompletionsApi`,
 * `openAIResponsesApi`, `anthropicMessagesApi`) are injected by `index.ts` so
 * this file runs and tests cleanly under plain Node.
 */

import {
  createProvider,
  envApiKeyAuth,
  type ApiKeyAuth,
  type Credential,
  type Provider,
  type ProviderAuthInteraction,
  type ProviderStreams,
} from "@earendil-works/pi-ai";
import {
  fetchMantleModels,
  parseListedModels,
  resolveEntitlements,
} from "./discovery.ts";
import {
  createMemoryGrantStore,
  filterModelsByGrants,
  type GrantStore,
} from "./grants.ts";
import {
  buildModels,
  normalizeGatewayRoot,
  PROVIDER_ID,
  PROVIDER_NAME,
  resolveGatewayRoot,
  type GatewayApi,
} from "./models.ts";

export type MantleApis = {
  "openai-completions": ProviderStreams;
  "openai-responses": ProviderStreams;
  "anthropic-messages": ProviderStreams;
};

export const API_KEY_AUTH_NAME = "AWS Bedrock Mantle API key (ABSK)";
export const AWS_BEARER_ENV_VAR = "AWS_BEARER_TOKEN_BEDROCK";
export const MANTLE_API_KEY_ENV_VAR = "BEDROCK_MANTLE_API_KEY";
export const US_WEST_2_API_KEY_ENV_VAR = "BEDROCK_MANTLE_US_WEST_2_API_KEY";
export const API_KEY_ENV_VARS = [AWS_BEARER_ENV_VAR, MANTLE_API_KEY_ENV_VAR] as const;
export const US_WEST_2_API_KEY_ENV_VARS = [
  US_WEST_2_API_KEY_ENV_VAR,
  AWS_BEARER_ENV_VAR,
  MANTLE_API_KEY_ENV_VAR,
] as const;

export interface MantleAuthOptions {
  envVars?: readonly string[];
  readFallbackKey?: () => string | undefined;
}

export interface MantleProviderOptions extends MantleAuthOptions {
  id?: string;
  name?: string;
}

type EnvReader = (name: string) => string | undefined;

const processEnv: EnvReader = (name) =>
  typeof process !== "undefined" ? process.env?.[name] : undefined;

export interface MantleProbeResult {
  ok: boolean;
  status: number;
  listed: number;
  available: number;
  unavailable: number;
  sample: string[];
  availableIds: string[];
}

export async function probeMantleKey(
  key: string,
  gatewayRoot: string,
  timeoutMs = 12_000,
  fetchImpl: typeof fetch = fetch,
): Promise<MantleProbeResult> {
  const root = normalizeGatewayRoot(gatewayRoot);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${root}/v1/models`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: controller.signal,
    });
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        listed: 0,
        available: 0,
        unavailable: 0,
        sample: [],
        availableIds: [],
      };
    }
    const payload = await response.json();
    const listed = parseListedModels(payload);
    if (listed.length === 0) {
      return {
        ok: true,
        status: response.status,
        listed: 0,
        available: 0,
        unavailable: 0,
        sample: [],
        availableIds: [],
      };
    }
    const checked = await resolveEntitlements(
      listed,
      root,
      key,
      controller.signal,
      fetchImpl,
    );
    return {
      ok: true,
      status: response.status,
      listed: checked.listedIds.length,
      available: checked.availableIds.length,
      unavailable: checked.unavailableIds.length,
      sample: checked.availableIds.slice(0, 5),
      availableIds: checked.availableIds,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function resolveEffectiveKey(
  credential: Credential | undefined,
  env: EnvReader = processEnv,
  envVars: readonly string[] = API_KEY_ENV_VARS,
  readFallbackKey?: () => string | undefined,
): string | undefined {
  const stored = credential?.type === "api_key" ? credential.key?.trim() : undefined;
  if (stored) return stored;
  for (const name of envVars) {
    const val = env(name)?.trim();
    if (val) return val;
  }
  const fallback = readFallbackKey?.()?.trim();
  return fallback || undefined;
}

export function mantleApiKeyAuth(
  gatewayRoot: string,
  fetchImpl: typeof fetch = fetch,
  grants?: GrantStore,
  onKey?: (key: string) => void,
  options?: MantleAuthOptions,
): ApiKeyAuth {
  const envVars = options?.envVars ?? API_KEY_ENV_VARS;
  const readFallbackKey = options?.readFallbackKey;
  const base = envApiKeyAuth(API_KEY_AUTH_NAME, [...envVars]);
  const root = normalizeGatewayRoot(gatewayRoot);

  return {
    ...base,

    async login(interaction: ProviderAuthInteraction) {
      interaction.signal?.throwIfAborted();
      const entered = await interaction.prompt({
        type: "secret",
        message: API_KEY_AUTH_NAME,
        placeholder: "ABSK... (long-term or short-term Bedrock API key)",
      });
      interaction.signal?.throwIfAborted();
      const key = entered.trim();
      if (!key) throw new Error("No Bedrock API key entered.");

      let probe: MantleProbeResult;
      try {
        probe = await probeMantleKey(key, root, 12_000, fetchImpl);
      } catch (error) {
        interaction.notify({
          type: "info",
          message: `Could not reach ${root} (${(error as Error).message}). Saving key anyway.`,
        });
        onKey?.(key);
        return { type: "api_key", key };
      }

      if (!probe.ok) {
        throw new Error(
          `AWS Bedrock Mantle (${root}) rejected the key (HTTP ${probe.status}). Verify the ABSK token, region, and IAM permission bedrock-mantle:CallWithBearerToken.`,
        );
      }

      grants?.record(key, root, probe.availableIds);
      onKey?.(key);
      const hint =
        probe.available > 0
          ? `Key accepted (${root}): ${probe.available}/${probe.listed} models available` +
            (probe.unavailable > 0 ? ` (${probe.unavailable} account-gated hidden)` : "") +
            `, e.g. ${probe.sample.join(", ")}.`
          : `Key accepted (${root}), but 0/${probe.listed} models reported available for this account.`;
      interaction.notify({ type: "info", message: hint });
      return { type: "api_key", key };
    },

    async resolve(input) {
      const resolved = await base.resolve(input);
      const key = resolved?.auth.apiKey?.trim();
      if (resolved && key) {
        return { ...resolved, auth: { ...resolved.auth, apiKey: key } };
      }
      const fallback = readFallbackKey?.()?.trim();
      if (fallback) {
        return { auth: { apiKey: fallback }, source: `${PROVIDER_ID} (auth.json)` };
      }
      return undefined;
    },
  };
}

export function buildMantleProvider(
  api: MantleApis,
  gatewayRoot: string = resolveGatewayRoot(),
  grants: GrantStore = createMemoryGrantStore(),
  options?: MantleProviderOptions,
): Provider<GatewayApi> {
  const id = options?.id ?? PROVIDER_ID;
  const name = options?.name ?? PROVIDER_NAME;
  const envVars = options?.envVars ?? API_KEY_ENV_VARS;
  const readFallbackKey = options?.readFallbackKey;
  const root = normalizeGatewayRoot(gatewayRoot);
  let effectiveKey: string | undefined;
  const noteCredential = (credential: Credential | undefined): void => {
    effectiveKey = resolveEffectiveKey(credential, processEnv, envVars, readFallbackKey);
  };
  const scoped = <T extends { id: string }>(models: readonly T[]): T[] =>
    filterModelsByGrants(models, effectiveKey, root, grants);

  const provider = createProvider<GatewayApi>({
    id,
    name,
    baseUrl: root,
    auth: {
      apiKey: mantleApiKeyAuth(
        root,
        undefined,
        grants,
        (key) => {
          effectiveKey = key;
        },
        { envVars, readFallbackKey },
      ),
    },
    models: buildModels(root, id),
    fetchModels: (context) =>
      fetchMantleModels(root, context, undefined, grants, undefined, {
        providerId: id,
        envVars,
        readFallbackKey,
      }),
    filterModels: (models, credential) => {
      noteCredential(credential);
      return scoped(models);
    },
    api,
  });

  return {
    ...provider,
    refreshModels: async (context) => {
      noteCredential(context.credential);
      await provider.refreshModels?.(context);
    },
    getModels: () => scoped(provider.getModels()),
    getAllModels: () => scoped(provider.getAllModels?.() ?? provider.getModels()),
  };
}

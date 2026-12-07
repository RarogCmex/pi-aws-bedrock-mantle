/**
 * Catalog -> pi `Model` conversion and region/surface URL builders.
 *
 * AWS Bedrock Mantle serves three distinct URL prefixes on the same host
 * (`https://bedrock-mantle.{region}.api.aws`):
 *
 *  - `/v1`        — OpenAI Chat Completions (and Responses API for GPT OSS)
 *  - `/openai/v1` — OpenAI Responses / Chat Completions for Gemma 4, Grok 4.x, GPT-5.x/6.x
 *  - `/anthropic` — Anthropic Messages API (pi's `anthropicMessagesApi` appends `/v1/messages`)
 *
 * Sending a model to the wrong prefix returns HTTP 400
 * `model '<id>' isn't supported on this route`, so every model carries its
 * verified surface `baseUrl` explicitly and pins `compat` rather than relying
 * on pi-ai URL auto-detection.
 */

import type {
  AnthropicMessagesCompat,
  Model,
  OpenAICompletionsCompat,
  OpenAIResponsesCompat,
} from "@earendil-works/pi-ai";
import {
  CATALOG,
  type CatalogEntry,
  type MantleSurface,
  type ThinkingControl,
} from "./catalog.ts";

export type GatewayApi = "openai-completions" | "openai-responses" | "anthropic-messages";
export type MantleModel = Model<GatewayApi>;

export const PROVIDER_ID = "aws-bedrock-mantle";
export const PROVIDER_NAME = "AWS Bedrock Mantle";
export const DEFAULT_REGION = "us-east-1";

export const US_WEST_2_REGION = "us-west-2";
export const US_WEST_2_PROVIDER_ID = "aws-bedrock-mantle-us-west-2";
export const US_WEST_2_PROVIDER_NAME = "AWS Bedrock Mantle (US West 2)";
export const US_WEST_2_BASE_URL = `https://bedrock-mantle.${US_WEST_2_REGION}.api.aws`;
export const ALL_PROVIDER_IDS: ReadonlySet<string> = new Set([
  PROVIDER_ID,
  US_WEST_2_PROVIDER_ID,
]);

export const MANTLE_REGIONS: readonly string[] = [
  "us-east-1",
  "us-east-2",
  "us-west-2",
  "eu-central-1",
  "eu-north-1",
  "eu-south-1",
  "eu-west-1",
  "eu-west-2",
  "ap-northeast-1",
  "ap-south-1",
  "ap-southeast-2",
  "ap-southeast-3",
  "sa-east-1",
  "us-gov-east-1",
  "us-gov-west-1",
];

type EnvReader = (name: string) => string | undefined;

const processEnv: EnvReader = (name) =>
  typeof process !== "undefined" ? process.env?.[name] : undefined;

export function resolveRegion(env: EnvReader = processEnv): string {
  const candidates = [
    env("BEDROCK_MANTLE_REGION"),
    env("AWS_REGION"),
    env("AWS_DEFAULT_REGION"),
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed) return trimmed;
  }
  return DEFAULT_REGION;
}

/**
 * Strip `/openai/v1`, `/v1`, `/anthropic`, or trailing slashes from a user-supplied
 * base URL so surface suffixes can be appended cleanly per model.
 */
export function normalizeGatewayRoot(url: string): string {
  return url
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/(?:openai\/v1|anthropic\/v1\/messages|anthropic|v1)$/i, "")
    .replace(/\/+$/, "");
}

export function resolveGatewayRoot(env: EnvReader = processEnv): string {
  const override = env("BEDROCK_MANTLE_BASE_URL")?.trim();
  if (override) return normalizeGatewayRoot(override);
  return `https://bedrock-mantle.${resolveRegion(env)}.api.aws`;
}

export function resolveUsWest2GatewayRoot(env: EnvReader = processEnv): string {
  const override = env("BEDROCK_MANTLE_US_WEST_2_BASE_URL")?.trim();
  if (override) return normalizeGatewayRoot(override);
  return US_WEST_2_BASE_URL;
}

export function surfaceBaseUrl(gatewayRoot: string, surface: MantleSurface): string {
  const root = normalizeGatewayRoot(gatewayRoot);
  switch (surface) {
    case "v1-chat":
    case "v1-responses":
      return `${root}/v1`;
    case "openai-v1-responses":
      return `${root}/openai/v1`;
    case "anthropic-messages":
      return `${root}/anthropic`;
  }
}

export function surfaceToApi(surface: MantleSurface): GatewayApi {
  switch (surface) {
    case "v1-chat":
      return "openai-completions";
    case "v1-responses":
    case "openai-v1-responses":
      return "openai-responses";
    case "anthropic-messages":
      return "anthropic-messages";
  }
}

const CHAT_COMPAT_BASE: OpenAICompletionsCompat = {
  maxTokensField: "max_completion_tokens",
  supportsStore: false,
  supportsDeveloperRole: false,
  supportsStrictMode: false,
  supportsLongCacheRetention: false,
  supportsOpenAIGrammarTools: false,
  supportsReasoningEffort: false,
  requiresToolResultName: false,
  requiresAssistantAfterToolResult: false,
  requiresThinkingAsText: false,
};

const CHAT_COMPAT_WITH_EFFORT: OpenAICompletionsCompat = {
  ...CHAT_COMPAT_BASE,
  supportsReasoningEffort: true,
};

const RESPONSES_COMPAT: OpenAIResponsesCompat = {
  supportsDeveloperRole: false,
  supportsStrictMode: false,
  supportsLongCacheRetention: false,
  supportsOpenAIGrammarTools: false,
};

const ANTHROPIC_COMPAT_STANDARD: AnthropicMessagesCompat = {
  supportsLongCacheRetention: false,
};

const ANTHROPIC_COMPAT_ADAPTIVE: AnthropicMessagesCompat = {
  supportsLongCacheRetention: false,
  forceAdaptiveThinking: true,
};

function thinkingLevelMap(thinking: ThinkingControl): MantleModel["thinkingLevelMap"] | undefined {
  switch (thinking.kind) {
    case "effort":
      return thinking.levels;
    case "anthropic":
      return thinking.levels;
    case "always":
    case "none":
      return undefined;
  }
}

function resolveCompat(
  entry: CatalogEntry,
): OpenAICompletionsCompat | OpenAIResponsesCompat | AnthropicMessagesCompat {
  switch (entry.surface) {
    case "v1-chat":
      return entry.chatReasoningEffort ? CHAT_COMPAT_WITH_EFFORT : CHAT_COMPAT_BASE;
    case "v1-responses":
    case "openai-v1-responses":
      return RESPONSES_COMPAT;
    case "anthropic-messages":
      return entry.thinking.kind === "anthropic" && entry.thinking.forceAdaptive
        ? ANTHROPIC_COMPAT_ADAPTIVE
        : ANTHROPIC_COMPAT_STANDARD;
  }
}

export function entryToModel(
  entry: CatalogEntry,
  gatewayRoot: string,
  providerId: string = PROVIDER_ID,
): MantleModel {
  const api = surfaceToApi(entry.surface);
  const baseUrl = surfaceBaseUrl(gatewayRoot, entry.surface);
  const map = thinkingLevelMap(entry.thinking);
  const base = {
    id: entry.id,
    name: entry.name,
    provider: providerId,
    baseUrl,
    reasoning: entry.thinking.kind !== "none",
    ...(map ? { thinkingLevelMap: { ...map } } : {}),
    input: [...entry.input] as ("text" | "image")[],
    cost: {
      ...entry.cost,
      ...(entry.cost.tiers ? { tiers: entry.cost.tiers.map((t) => ({ ...t })) } : {}),
    },
    contextWindow: entry.contextWindow,
    maxTokens: entry.maxTokens,
  };

  if (api === "openai-completions") {
    return {
      ...base,
      api,
      compat: resolveCompat(entry) as OpenAICompletionsCompat,
    } satisfies Model<"openai-completions">;
  }
  if (api === "openai-responses") {
    return {
      ...base,
      api,
      compat: resolveCompat(entry) as OpenAIResponsesCompat,
    } satisfies Model<"openai-responses">;
  }
  return {
    ...base,
    api,
    compat: resolveCompat(entry) as AnthropicMessagesCompat,
  } satisfies Model<"anthropic-messages">;
}

export function buildModels(
  gatewayRoot: string = resolveGatewayRoot(),
  providerId: string = PROVIDER_ID,
): MantleModel[] {
  return CATALOG.map((entry) => entryToModel(entry, gatewayRoot, providerId));
}

/** Infer surface & safe defaults for any new Mantle model ID discovered live. */
export function inferSurfaceForUnknownId(id: string): MantleSurface {
  const lower = id.toLowerCase();
  if (lower.startsWith("anthropic.")) return "anthropic-messages";
  if (lower.startsWith("openai.gpt-oss-")) return "v1-responses";
  if (
    lower.startsWith("google.gemma-4-") ||
    lower.startsWith("xai.grok-") ||
    lower.startsWith("openai.gpt-5") ||
    lower.startsWith("openai.gpt-6")
  ) {
    return "openai-v1-responses";
  }
  return "v1-chat";
}

export function unknownIdToModel(
  id: string,
  gatewayRoot: string,
  providerId: string = PROVIDER_ID,
): MantleModel {
  const surface = inferSurfaceForUnknownId(id);
  const lower = id.toLowerCase();
  const isAnthropicAdaptive =
    surface === "anthropic-messages" &&
    /(?:opus-4-[78]|-5(?:\.\d+)?(?:$|-)|fable|mythos)/.test(lower);
  const reasoning =
    surface === "anthropic-messages" ||
    surface === "openai-v1-responses" ||
    surface === "v1-responses" ||
    /think|reason|r1|glm-5|glm-4\.[789]|deepseek\.v3|minimax-m2|kimi-k[23]/i.test(lower);
  const entry: CatalogEntry = {
    id,
    name: id,
    surface,
    contextWindow: surface === "anthropic-messages" ? 200_000 : 128_000,
    maxTokens: 16_384,
    input: /vl|vision|gemma-4|grok-4|gpt-[56]|claude/i.test(lower) ? ["text", "image"] : ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    thinking:
      surface === "anthropic-messages"
        ? { kind: "anthropic", forceAdaptive: isAnthropicAdaptive }
        : reasoning
          ? { kind: "always" }
          : { kind: "none" },
  };
  return entryToModel(entry, gatewayRoot, providerId);
}

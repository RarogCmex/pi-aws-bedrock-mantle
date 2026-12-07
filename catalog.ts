/**
 * Curated AWS Bedrock Mantle catalog.
 *
 * Pure data — zero pi-runtime imports, zero network calls.
 *
 * Every entry comes from:
 *  - Official AWS Bedrock model cards (`docs.aws.amazon.com/bedrock/latest/userguide/model-cards.html`)
 *  - Live `GET /v1/models` listings across Mantle commercial regions (`us-east-1`, `us-west-2`, `ap-south-1`)
 *  - Official AWS Bedrock Price List (`pricing.us-east-1.amazonaws.com/.../AmazonBedrock/current/us-east-1/index.csv`)
 *    and pi-ai's `amazon-bedrock.json` for In-Region Standard USD per 1M tokens.
 *
 * Surface routing on `bedrock-mantle.{region}.api.aws`:
 *  - `v1-chat`:             `https://bedrock-mantle.{region}.api.aws/v1` (`openai-completions`)
 *  - `v1-responses`:        `https://bedrock-mantle.{region}.api.aws/v1` (`openai-responses`) — GPT OSS models
 *  - `openai-v1-responses`: `https://bedrock-mantle.{region}.api.aws/openai/v1` (`openai-responses`) — Gemma 4, Grok 4.x, GPT-5.x/6.x
 *  - `anthropic-messages`:  `https://bedrock-mantle.{region}.api.aws/anthropic` (`anthropic-messages`, SDK appends `/v1/messages`)
 */

import type { ModelCost, ThinkingLevelMap } from "@earendil-works/pi-ai";

export type MantleSurface =
  | "v1-chat"
  | "v1-responses"
  | "openai-v1-responses"
  | "anthropic-messages";

export type ThinkingControl =
  | { kind: "none" }
  | { kind: "always" }
  | { kind: "effort"; levels: ThinkingLevelMap }
  | {
      kind: "anthropic";
      forceAdaptive: boolean;
      levels?: ThinkingLevelMap;
    };

export interface CatalogEntry {
  readonly id: string;
  readonly name: string;
  readonly surface: MantleSurface;
  readonly contextWindow: number;
  readonly maxTokens: number;
  readonly input: readonly ("text" | "image")[];
  readonly cost: ModelCost;
  readonly thinking: ThinkingControl;
  /** Chat Completions only: true when AWS docs explicitly document `reasoning_effort`. */
  readonly chatReasoningEffort?: boolean;
}

const ZERO_COST: ModelCost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

const GPT_OSS_EFFORT: ThinkingLevelMap = {
  off: null,
  minimal: null,
  low: "low",
  medium: "medium",
  high: "high",
};

const NEMOTRON_EFFORT: ThinkingLevelMap = {
  off: "none",
  minimal: null,
  low: "low",
  medium: "medium",
  high: "high",
};

const GEMMA4_EFFORT: ThinkingLevelMap = {
  off: "none",
  minimal: "low",
  low: "low",
  medium: "medium",
  high: "high",
};

const GROK_43_EFFORT: ThinkingLevelMap = {
  off: "none",
  minimal: null,
  low: "low",
  medium: "medium",
  high: "high",
};

const GROK_46_EFFORT: ThinkingLevelMap = {
  off: null,
  minimal: null,
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
};

const OPENAI_GPT_EFFORT: ThinkingLevelMap = {
  off: "none",
  minimal: "minimal",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
};

const CLAUDE_ADAPTIVE_XHIGH: ThinkingLevelMap = {
  minimal: "low",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
  max: "max",
};

const CLAUDE_ADAPTIVE_ALWAYS_ON: ThinkingLevelMap = {
  off: null,
  minimal: "low",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
  max: "max",
};

const GPT_54_COST: ModelCost = {
  input: 2.75,
  output: 16.5,
  cacheRead: 0.275,
  cacheWrite: 0,
  tiers: [{ inputTokensAbove: 272_000, input: 5.5, output: 24.75, cacheRead: 0.55, cacheWrite: 0 }],
};

const GPT_55_COST: ModelCost = {
  input: 5.5,
  output: 33,
  cacheRead: 0.55,
  cacheWrite: 0,
  tiers: [{ inputTokensAbove: 272_000, input: 11, output: 49.5, cacheRead: 1.1, cacheWrite: 0 }],
};

const GPT_56_LUNA_COST: ModelCost = {
  input: 0.22,
  output: 1.32,
  cacheRead: 0.022,
  cacheWrite: 0.275,
  tiers: [{ inputTokensAbove: 272_000, input: 0.44, output: 1.98, cacheRead: 0.044, cacheWrite: 0.55 }],
};

const GPT_56_SOL_COST: ModelCost = {
  input: 4.4,
  output: 22,
  cacheRead: 0.44,
  cacheWrite: 5.5,
  tiers: [{ inputTokensAbove: 272_000, input: 8.8, output: 33, cacheRead: 0.88, cacheWrite: 11 }],
};

const GPT_56_TERRA_COST: ModelCost = {
  input: 2.2,
  output: 13.2,
  cacheRead: 0.22,
  cacheWrite: 2.75,
  tiers: [{ inputTokensAbove: 272_000, input: 4.4, output: 19.8, cacheRead: 0.44, cacheWrite: 5.5 }],
};

const GPT_6_ASTRA_COST: ModelCost = {
  input: 11,
  output: 55,
  cacheRead: 1.1,
  cacheWrite: 13.75,
  tiers: [{ inputTokensAbove: 272_000, input: 22, output: 82.5, cacheRead: 2.2, cacheWrite: 27.5 }],
};

const GPT_6_LUNA_COST: ModelCost = {
  input: 0.11,
  output: 0.55,
  cacheRead: 0.011,
  cacheWrite: 0.1375,
  tiers: [{ inputTokensAbove: 272_000, input: 0.22, output: 0.825, cacheRead: 0.022, cacheWrite: 0.275 }],
};

const GPT_6_SOL_COST: ModelCost = {
  input: 2.2,
  output: 11,
  cacheRead: 0.22,
  cacheWrite: 2.75,
  tiers: [{ inputTokensAbove: 272_000, input: 4.4, output: 16.5, cacheRead: 0.44, cacheWrite: 5.5 }],
};

const GPT_61_SOL_COST: ModelCost = {
  input: 2.2,
  output: 11,
  cacheRead: 0.11,
  cacheWrite: 2.75,
  tiers: [{ inputTokensAbove: 272_000, input: 4.4, output: 16.5, cacheRead: 0.22, cacheWrite: 5.5 }],
};

const GPT_61_TERRA_COST: ModelCost = {
  input: 1.1,
  output: 5.5,
  cacheRead: 0.055,
  cacheWrite: 1.375,
  tiers: [{ inputTokensAbove: 272_000, input: 2.2, output: 8.25, cacheRead: 0.11, cacheWrite: 2.75 }],
};

const GPT_62_ASTRA_COST: ModelCost = {
  input: 8.8,
  output: 44,
  cacheRead: 0.44,
  cacheWrite: 11,
  tiers: [{ inputTokensAbove: 272_000, input: 17.6, output: 66, cacheRead: 0.88, cacheWrite: 22 }],
};

const GPT_62_SOL_COST: ModelCost = {
  input: 2.2,
  output: 11,
  cacheRead: 0.11,
  cacheWrite: 2.75,
  tiers: [{ inputTokensAbove: 272_000, input: 4.4, output: 16.5, cacheRead: 0.22, cacheWrite: 5.5 }],
};

const CLAUDE_HAIKU_55_COST: ModelCost = {
  input: 0.11,
  output: 0.55,
  cacheRead: 0.011,
  cacheWrite: 0.1375,
  tiers: [{ inputTokensAbove: 100_000, input: 0.55, output: 2.75, cacheRead: 0.055, cacheWrite: 0.6875 }],
};

export const CATALOG: readonly CatalogEntry[] = [
  // ── DeepSeek (/v1 Chat Completions) ────────────────────────────────────────
  {
    id: "deepseek.v3.1",
    name: "DeepSeek-V3.1",
    surface: "v1-chat",
    contextWindow: 163_840,
    maxTokens: 81_920,
    input: ["text"],
    cost: { input: 0.58, output: 1.68, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },
  {
    id: "deepseek.v3.2",
    name: "DeepSeek V3.2",
    surface: "v1-chat",
    contextWindow: 163_840,
    maxTokens: 81_920,
    input: ["text"],
    cost: { input: 0.62, output: 1.85, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },

  // ── Google Gemma 3 (/v1 Chat Completions) ──────────────────────────────────
  {
    id: "google.gemma-3-4b-it",
    name: "Gemma 3 4B IT",
    surface: "v1-chat",
    contextWindow: 131_072,
    maxTokens: 8_192,
    input: ["text", "image"],
    cost: { input: 0.04, output: 0.08, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "google.gemma-3-12b-it",
    name: "Gemma 3 12B IT",
    surface: "v1-chat",
    contextWindow: 131_072,
    maxTokens: 8_192,
    input: ["text", "image"],
    cost: { input: 0.09, output: 0.29, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "google.gemma-3-27b-it",
    name: "Gemma 3 27B IT",
    surface: "v1-chat",
    contextWindow: 131_072,
    maxTokens: 8_192,
    input: ["text", "image"],
    cost: { input: 0.23, output: 0.38, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },

  // ── Google Gemma 4 (/openai/v1 Responses — reasoning tokens only via Responses)
  {
    id: "google.gemma-4-e2b",
    name: "Gemma 4 E2B IT",
    surface: "openai-v1-responses",
    contextWindow: 131_072,
    maxTokens: 8_192,
    input: ["text", "image"],
    cost: { input: 0.04, output: 0.08, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "effort", levels: GEMMA4_EFFORT },
  },
  {
    id: "google.gemma-4-26b-a4b",
    name: "Gemma 4 26B A4B IT",
    surface: "openai-v1-responses",
    contextWindow: 262_144,
    maxTokens: 32_768,
    input: ["text", "image"],
    cost: { input: 0.13, output: 0.4, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "effort", levels: GEMMA4_EFFORT },
  },
  {
    id: "google.gemma-4-31b",
    name: "Gemma 4 31B IT",
    surface: "openai-v1-responses",
    contextWindow: 262_144,
    maxTokens: 32_768,
    input: ["text", "image"],
    cost: { input: 0.14, output: 0.4, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "effort", levels: GEMMA4_EFFORT },
  },

  // ── MiniMax (/v1 Chat Completions) ─────────────────────────────────────────
  {
    id: "minimax.minimax-m2",
    name: "MiniMax-M2",
    surface: "v1-chat",
    contextWindow: 204_608,
    maxTokens: 128_000,
    input: ["text"],
    cost: { input: 0.3, output: 1.2, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },
  {
    id: "minimax.minimax-m2.1",
    name: "MiniMax-M2.1",
    surface: "v1-chat",
    contextWindow: 196_608,
    maxTokens: 131_072,
    input: ["text"],
    cost: { input: 0.3, output: 1.2, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },
  {
    id: "minimax.minimax-m2.5",
    name: "MiniMax-M2.5",
    surface: "v1-chat",
    contextWindow: 196_608,
    maxTokens: 98_304,
    input: ["text"],
    cost: { input: 0.3, output: 1.2, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },

  // ── Mistral AI (/v1 Chat Completions) ──────────────────────────────────────
  {
    id: "mistral.devstral-2-123b",
    name: "Devstral 2 123B",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 32_768,
    input: ["text"],
    cost: { input: 0.4, output: 2.0, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "mistral.magistral-small-2509",
    name: "Magistral Small 1.2",
    surface: "v1-chat",
    contextWindow: 128_000,
    maxTokens: 40_000,
    input: ["text", "image"],
    cost: { input: 0.5, output: 1.5, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },
  {
    id: "mistral.ministral-3-3b-instruct",
    name: "Ministral 3 3B",
    surface: "v1-chat",
    contextWindow: 256_000,
    maxTokens: 8_192,
    input: ["text", "image"],
    cost: { input: 0.1, output: 0.1, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "mistral.ministral-3-8b-instruct",
    name: "Ministral 3 8B",
    surface: "v1-chat",
    contextWindow: 128_000,
    maxTokens: 8_192,
    input: ["text", "image"],
    cost: { input: 0.15, output: 0.15, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "mistral.ministral-3-14b-instruct",
    name: "Ministral 14B 3.0",
    surface: "v1-chat",
    contextWindow: 128_000,
    maxTokens: 8_192,
    input: ["text", "image"],
    cost: { input: 0.2, output: 0.2, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "mistral.mistral-large-3-675b-instruct",
    name: "Mistral Large 3",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 32_768,
    input: ["text", "image"],
    cost: { input: 0.5, output: 1.5, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "mistral.voxtral-mini-3b-2507",
    name: "Voxtral Mini 3B 2507",
    surface: "v1-chat",
    contextWindow: 32_768,
    maxTokens: 4_096,
    input: ["text"],
    cost: { input: 0.04, output: 0.04, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "mistral.voxtral-small-24b-2507",
    name: "Voxtral Small 24B 2507",
    surface: "v1-chat",
    contextWindow: 32_768,
    maxTokens: 8_192,
    input: ["text"],
    cost: { input: 0.1, output: 0.3, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },

  // ── Moonshot AI (/v1 Chat Completions) ─────────────────────────────────────
  {
    id: "moonshotai.kimi-k2-thinking",
    name: "Kimi K2 Thinking",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 16_000,
    input: ["text"],
    cost: { input: 0.6, output: 2.5, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },
  {
    id: "moonshotai.kimi-k2.5",
    name: "Kimi K2.5",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 16_384,
    input: ["text", "image"],
    cost: { input: 0.6, output: 3.0, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },

  // ── NVIDIA (/v1 Chat Completions) ──────────────────────────────────────────
  {
    id: "nvidia.nemotron-nano-9b-v2",
    name: "NVIDIA Nemotron Nano 9B v2",
    surface: "v1-chat",
    contextWindow: 131_072,
    maxTokens: 8_192,
    input: ["text"],
    cost: { input: 0.06, output: 0.23, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "nvidia.nemotron-nano-12b-v2",
    name: "NVIDIA Nemotron Nano 12B v2 VL",
    surface: "v1-chat",
    contextWindow: 131_072,
    maxTokens: 8_192,
    input: ["text", "image"],
    cost: { input: 0.2, output: 0.6, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "nvidia.nemotron-nano-3-30b",
    name: "NVIDIA Nemotron Nano 3 30B",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 8_192,
    input: ["text"],
    cost: { input: 0.06, output: 0.24, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "effort", levels: NEMOTRON_EFFORT },
    chatReasoningEffort: true,
  },
  {
    id: "nvidia.nemotron-super-3-120b",
    name: "NVIDIA Nemotron 3 Super 120B",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 131_072,
    input: ["text"],
    cost: { input: 0.15, output: 0.65, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "effort", levels: NEMOTRON_EFFORT },
    chatReasoningEffort: true,
  },

  // ── OpenAI GPT-OSS (/v1 Responses) ─────────────────────────────────────────
  {
    id: "openai.gpt-oss-20b",
    name: "GPT OSS 20B",
    surface: "v1-responses",
    contextWindow: 131_072,
    maxTokens: 16_384,
    input: ["text"],
    cost: { input: 0.07, output: 0.3, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "effort", levels: GPT_OSS_EFFORT },
  },
  {
    id: "openai.gpt-oss-120b",
    name: "GPT OSS 120B",
    surface: "v1-responses",
    contextWindow: 131_072,
    maxTokens: 16_384,
    input: ["text"],
    cost: { input: 0.15, output: 0.6, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "effort", levels: GPT_OSS_EFFORT },
  },
  {
    id: "openai.gpt-oss-safeguard-20b",
    name: "GPT OSS Safeguard 20B",
    surface: "v1-responses",
    contextWindow: 128_000,
    maxTokens: 16_384,
    input: ["text"],
    cost: { input: 0.07, output: 0.2, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "effort", levels: GPT_OSS_EFFORT },
  },
  {
    id: "openai.gpt-oss-safeguard-120b",
    name: "GPT OSS Safeguard 120B",
    surface: "v1-responses",
    contextWindow: 128_000,
    maxTokens: 16_384,
    input: ["text"],
    cost: { input: 0.15, output: 0.6, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "effort", levels: GPT_OSS_EFFORT },
  },

  // ── Qwen (/v1 Chat Completions) ────────────────────────────────────────────
  {
    id: "qwen.qwen3-32b",
    name: "Qwen3 32B",
    surface: "v1-chat",
    contextWindow: 32_768,
    maxTokens: 16_384,
    input: ["text"],
    cost: { input: 0.15, output: 0.6, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },
  {
    id: "qwen.qwen3-235b-a22b-2507",
    name: "Qwen3 235B A22B 2507",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 131_072,
    input: ["text"],
    cost: { input: 0.22, output: 0.88, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },
  {
    id: "qwen.qwen3-coder-30b-a3b-instruct",
    name: "Qwen3-Coder 30B A3B",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 131_072,
    input: ["text"],
    cost: { input: 0.15, output: 0.6, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "qwen.qwen3-coder-480b-a35b-instruct",
    name: "Qwen3-Coder 480B A35B",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 65_536,
    input: ["text"],
    cost: { input: 0.45, output: 1.8, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "qwen.qwen3-coder-next",
    name: "Qwen3 Coder Next",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 65_536,
    input: ["text"],
    cost: { input: 0.5, output: 1.2, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "qwen.qwen3-next-80b-a3b-instruct",
    name: "Qwen3-Next 80B A3B",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 262_000,
    input: ["text"],
    cost: { input: 0.14, output: 1.2, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },
  {
    id: "qwen.qwen3-vl-235b-a22b-instruct",
    name: "Qwen3 VL 235B A22B",
    surface: "v1-chat",
    contextWindow: 262_144,
    maxTokens: 262_000,
    input: ["text", "image"],
    cost: { input: 0.53, output: 2.66, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },

  // ── Writer (/v1 Chat Completions) ──────────────────────────────────────────
  {
    id: "writer.palmyra-vision-7b",
    name: "Palmyra Vision 7B",
    surface: "v1-chat",
    contextWindow: 4_096,
    maxTokens: 4_096,
    input: ["text", "image"],
    cost: { input: 0.15, output: 0.6, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "none" },
  },

  // ── xAI Grok (/openai/v1 Responses — encrypted reasoning only via Responses)
  {
    id: "xai.grok-4.3",
    name: "Grok 4.3",
    surface: "openai-v1-responses",
    contextWindow: 1_000_000,
    maxTokens: 131_072,
    input: ["text", "image"],
    cost: { input: 1.25, output: 2.5, cacheRead: 0.2, cacheWrite: 0 },
    thinking: { kind: "effort", levels: GROK_43_EFFORT },
  },
  {
    id: "xai.grok-4.6",
    name: "Grok 4.6",
    surface: "openai-v1-responses",
    contextWindow: 500_000,
    maxTokens: 500_000,
    input: ["text", "image"],
    cost: { input: 2.2, output: 6.6, cacheRead: 0.55, cacheWrite: 0 },
    thinking: { kind: "effort", levels: GROK_46_EFFORT },
  },

  // ── Z.AI GLM (/v1 Chat Completions) ────────────────────────────────────────
  {
    id: "zai.glm-4.6",
    name: "GLM-4.6",
    surface: "v1-chat",
    contextWindow: 202_752,
    maxTokens: 131_072,
    input: ["text"],
    cost: ZERO_COST,
    thinking: { kind: "always" },
  },
  {
    id: "zai.glm-4.7",
    name: "GLM-4.7",
    surface: "v1-chat",
    contextWindow: 202_752,
    maxTokens: 131_072,
    input: ["text"],
    cost: { input: 0.6, output: 2.2, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },
  {
    id: "zai.glm-4.7-flash",
    name: "GLM-4.7-Flash",
    surface: "v1-chat",
    contextWindow: 202_752,
    maxTokens: 131_072,
    input: ["text"],
    cost: { input: 0.07, output: 0.4, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },
  {
    id: "zai.glm-5",
    name: "GLM-5",
    surface: "v1-chat",
    contextWindow: 202_752,
    maxTokens: 131_072,
    input: ["text"],
    cost: { input: 1.0, output: 3.2, cacheRead: 0, cacheWrite: 0 },
    thinking: { kind: "always" },
  },

  // ── OpenAI Closed-Weight GPT-5.x / GPT-6.x (/openai/v1 Responses; gated per account)
  {
    id: "openai.gpt-5.4",
    name: "GPT-5.4",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_54_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-5.4-2026-03-05",
    name: "GPT-5.4 (2026-03-05)",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_54_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-5.5",
    name: "GPT-5.5",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_55_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-5.5-2026-04-23",
    name: "GPT-5.5 (2026-04-23)",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_55_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-5.6-luna",
    name: "GPT-5.6 Luna",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_56_LUNA_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-5.6-sol",
    name: "GPT-5.6 Sol",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_56_SOL_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-5.6-terra",
    name: "GPT-5.6 Terra",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_56_TERRA_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-6-astra",
    name: "GPT-6 Astra",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_6_ASTRA_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-6-luna",
    name: "GPT-6 Luna",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_6_LUNA_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-6-sol",
    name: "GPT-6 Sol",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_6_SOL_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-6.1-sol",
    name: "GPT-6.1 Sol",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_61_SOL_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-6.1-terra",
    name: "GPT-6.1 Terra",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_61_TERRA_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-6.2-astra",
    name: "GPT-6.2 Astra",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_62_ASTRA_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },
  {
    id: "openai.gpt-6.2-sol",
    name: "GPT-6.2 Sol",
    surface: "openai-v1-responses",
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: GPT_62_SOL_COST,
    thinking: { kind: "effort", levels: OPENAI_GPT_EFFORT },
  },

  // ── Anthropic Claude (/anthropic/v1/messages; gated per account) ─────────────
  {
    id: "anthropic.claude-haiku-4-5",
    name: "Claude Haiku 4.5",
    surface: "anthropic-messages",
    contextWindow: 200_000,
    maxTokens: 64_000,
    input: ["text", "image"],
    cost: { input: 1.1, output: 5.5, cacheRead: 0.11, cacheWrite: 1.375 },
    thinking: { kind: "anthropic", forceAdaptive: false },
  },
  {
    id: "anthropic.claude-opus-4-7",
    name: "Claude Opus 4.7",
    surface: "anthropic-messages",
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: { input: 5.5, output: 27.5, cacheRead: 0.55, cacheWrite: 6.875 },
    thinking: { kind: "anthropic", forceAdaptive: true, levels: CLAUDE_ADAPTIVE_XHIGH },
  },
  {
    id: "anthropic.claude-opus-4-8",
    name: "Claude Opus 4.8",
    surface: "anthropic-messages",
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: { input: 5.5, output: 27.5, cacheRead: 0.55, cacheWrite: 6.875 },
    thinking: { kind: "anthropic", forceAdaptive: true, levels: CLAUDE_ADAPTIVE_XHIGH },
  },
  {
    id: "anthropic.claude-haiku-5-5",
    name: "Claude Haiku 5.5",
    surface: "anthropic-messages",
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: CLAUDE_HAIKU_55_COST,
    thinking: { kind: "anthropic", forceAdaptive: true, levels: CLAUDE_ADAPTIVE_XHIGH },
  },
  {
    id: "anthropic.claude-sonnet-5",
    name: "Claude Sonnet 5",
    surface: "anthropic-messages",
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: { input: 2.2, output: 11, cacheRead: 0.22, cacheWrite: 2.75 },
    thinking: { kind: "anthropic", forceAdaptive: true, levels: CLAUDE_ADAPTIVE_XHIGH },
  },
  {
    id: "anthropic.claude-sonnet-5-5",
    name: "Claude Sonnet 5.5",
    surface: "anthropic-messages",
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: { input: 2.2, output: 11, cacheRead: 0.11, cacheWrite: 2.75 },
    thinking: { kind: "anthropic", forceAdaptive: true, levels: CLAUDE_ADAPTIVE_XHIGH },
  },
  {
    id: "anthropic.claude-opus-5",
    name: "Claude Opus 5",
    surface: "anthropic-messages",
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: { input: 5.5, output: 27.5, cacheRead: 0.55, cacheWrite: 6.875 },
    thinking: { kind: "anthropic", forceAdaptive: true, levels: CLAUDE_ADAPTIVE_XHIGH },
  },
  {
    id: "anthropic.claude-opus-5-5",
    name: "Claude Opus 5.5",
    surface: "anthropic-messages",
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: { input: 4.4, output: 22, cacheRead: 0.22, cacheWrite: 5.5 },
    thinking: { kind: "anthropic", forceAdaptive: true, levels: CLAUDE_ADAPTIVE_ALWAYS_ON },
  },
  {
    id: "anthropic.claude-fable-5",
    name: "Claude Fable 5",
    surface: "anthropic-messages",
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: { input: 11, output: 55, cacheRead: 1.1, cacheWrite: 13.75 },
    thinking: { kind: "anthropic", forceAdaptive: true, levels: CLAUDE_ADAPTIVE_ALWAYS_ON },
  },
  {
    id: "anthropic.claude-fable-5-1",
    name: "Claude Fable 5.1",
    surface: "anthropic-messages",
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: { input: 11, output: 55, cacheRead: 0.275, cacheWrite: 13.75 },
    thinking: { kind: "anthropic", forceAdaptive: true, levels: CLAUDE_ADAPTIVE_ALWAYS_ON },
  },
  {
    id: "anthropic.claude-mythos-5",
    name: "Claude Mythos 5",
    surface: "anthropic-messages",
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    input: ["text", "image"],
    cost: ZERO_COST,
    thinking: { kind: "anthropic", forceAdaptive: true, levels: CLAUDE_ADAPTIVE_ALWAYS_ON },
  },
  {
    id: "anthropic.claude-mulberry-trn2-208k-20251001",
    name: "Claude Mulberry (Trainium2)",
    surface: "anthropic-messages",
    contextWindow: 208_000,
    maxTokens: 64_000,
    input: ["text", "image"],
    cost: ZERO_COST,
    thinking: { kind: "anthropic", forceAdaptive: false },
  },
];

export const CATALOG_BY_ID: ReadonlyMap<string, CatalogEntry> = new Map(
  CATALOG.map((entry) => [entry.id, entry]),
);

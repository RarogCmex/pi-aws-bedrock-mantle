/**
 * Wire-format tests across all three Mantle APIs (`openai-completions`,
 * `openai-responses`, `anthropic-messages`) and both OpenAI prefixes (`/v1`,
 * `/openai/v1`) using pi-ai's real protocol adapters.
 */

import assert from "node:assert/strict";
import test, { afterEach, describe } from "node:test";
import { anthropicMessagesApi } from "@earendil-works/pi-ai/api/anthropic-messages.lazy";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { openAIResponsesApi } from "@earendil-works/pi-ai/api/openai-responses.lazy";
import {
  normalizeContext,
  type Context,
  type Model,
  type ThinkingLevel,
  type Tool,
  type TranscriptContext,
} from "@earendil-works/pi-ai";
import { Type } from "typebox";
import { CATALOG_BY_ID } from "../catalog.ts";
import {
  entryToModel,
  US_WEST_2_BASE_URL,
  US_WEST_2_PROVIDER_ID,
  type GatewayApi,
} from "../models.ts";

const ROOT = "https://bedrock-mantle.us-east-1.api.aws";
const adapters = {
  "openai-completions": openAICompletionsApi(),
  "openai-responses": openAIResponsesApi(),
  "anthropic-messages": anthropicMessagesApi(),
};

const weatherTool: Tool = {
  name: "get_weather",
  description: "Look up weather for a city.",
  parameters: Type.Object({ city: Type.String() }),
};

function modelFor<TApi extends GatewayApi>(
  id: string,
  root: string = ROOT,
  providerId?: string,
): Model<TApi> {
  const entry = CATALOG_BY_ID.get(id);
  assert.ok(entry, `${id} missing from catalog`);
  return entryToModel(entry, root, providerId) as Model<TApi>;
}

function makeTranscript(overrides: Partial<Context> = {}): TranscriptContext {
  return normalizeContext({
    systemPrompt: "You are a helpful assistant.",
    messages: [{ role: "user", content: "Reply hi.", timestamp: Date.now() }],
    ...overrides,
  });
}

let lastUrl: string | undefined;
let lastHeaders: Record<string, string> | undefined;

afterEach(() => {
  lastUrl = undefined;
  lastHeaders = undefined;
});

async function capturePayload<TApi extends GatewayApi>(
  target: Model<TApi>,
  options: { reasoning?: ThinkingLevel; maxTokens?: number; tools?: Tool[] } = {},
): Promise<Record<string, any>> {
  let captured: Record<string, any> | undefined;
  const blocked = new Error("network blocked by wire test");
  const api = adapters[target.api];
  const stream = api.streamSimple(target as never, makeTranscript({ tools: options.tools }), {
    apiKey: "ABSK-test-token",
    reasoning: options.reasoning,
    maxTokens: options.maxTokens ?? 1024,
    onPayload: (body) => {
      captured = body as Record<string, any>;
    },
    fetch: ((url: RequestInfo | URL, init?: RequestInit) => {
      lastUrl = String(url);
      lastHeaders = Object.fromEntries(new Headers(init?.headers).entries());
      throw blocked;
    }) as unknown as typeof fetch,
  });

  for await (const ev of stream) {
    if (ev.type === "error" || ev.type === "done") break;
  }

  assert.ok(captured, `adapter did not emit payload for ${target.id}`);
  return JSON.parse(JSON.stringify(captured));
}

describe("wire format: /v1 chat completions", () => {
  test("deepseek.v3.2 uses /v1/chat/completions, Bearer auth, no store, no developer role, no reasoning_effort", async () => {
    const body = await capturePayload(modelFor("deepseek.v3.2"), {
      reasoning: "high",
      tools: [weatherTool],
    });
    assert.equal(lastUrl, `${ROOT}/v1/chat/completions`);
    assert.equal(lastHeaders?.authorization, "Bearer ABSK-test-token");
    assert.equal(body.model, "deepseek.v3.2");
    assert.equal(body.max_completion_tokens, 1024);
    assert.equal("store" in body, false);
    assert.equal("reasoning_effort" in body, false);
    assert.equal(body.messages[0].role, "system");
    assert.equal(body.tools[0].function.name, "get_weather");
    assert.equal("strict" in body.tools[0].function, false);
  });

  test("nvidia.nemotron-super-3-120b sends reasoning_effort none/high", async () => {
    const offBody = await capturePayload(modelFor("nvidia.nemotron-super-3-120b"));
    assert.equal(offBody.reasoning_effort, "none");

    const highBody = await capturePayload(modelFor("nvidia.nemotron-super-3-120b"), {
      reasoning: "high",
    });
    assert.equal(highBody.reasoning_effort, "high");
  });
});

describe("wire format: /v1 & /openai/v1 responses", () => {
  test("openai.gpt-oss-120b hits /v1/responses (not /openai/v1), omits reasoning when off", async () => {
    const offBody = await capturePayload(modelFor("openai.gpt-oss-120b"));
    assert.equal(lastUrl, `${ROOT}/v1/responses`);
    assert.equal(offBody.store, false);
    assert.equal("reasoning" in offBody, false);

    const medBody = await capturePayload(modelFor("openai.gpt-oss-120b"), {
      reasoning: "medium",
    });
    assert.equal(medBody.reasoning?.effort, "medium");
    assert.deepEqual(medBody.include, ["reasoning.encrypted_content"]);
  });

  test("google.gemma-4-31b hits /openai/v1/responses and uses system role", async () => {
    const body = await capturePayload(modelFor("google.gemma-4-31b"), {
      reasoning: "high",
    });
    assert.equal(lastUrl, `${ROOT}/openai/v1/responses`);
    assert.equal(body.input[0].role, "system");
    assert.equal(body.reasoning?.effort, "high");
  });

  test("xai.grok-4.6 hits /openai/v1/responses, omits reasoning when off, supports xhigh", async () => {
    const offBody = await capturePayload(modelFor("xai.grok-4.6"));
    assert.equal(lastUrl, `${ROOT}/openai/v1/responses`);
    assert.equal("reasoning" in offBody, false);

    const xhighBody = await capturePayload(
      modelFor("xai.grok-4.6", US_WEST_2_BASE_URL, US_WEST_2_PROVIDER_ID),
      { reasoning: "xhigh" },
    );
    assert.equal(lastUrl, `${US_WEST_2_BASE_URL}/openai/v1/responses`);
    assert.equal(xhighBody.reasoning?.effort, "xhigh");
  });
});

describe("wire format: /anthropic/v1/messages", () => {
  test("claude-opus-4-7 hits /anthropic/v1/messages and forces adaptive thinking", async () => {
    const body = await capturePayload(modelFor("anthropic.claude-opus-4-7"), {
      reasoning: "high",
    });
    assert.ok(lastUrl);
    const parsedUrl = new URL(lastUrl);
    assert.equal(parsedUrl.origin, ROOT);
    assert.equal(parsedUrl.pathname, "/anthropic/v1/messages");
    assert.equal(lastHeaders?.["x-api-key"], "ABSK-test-token");
    assert.deepEqual(body.thinking, { type: "adaptive", display: "summarized" });
    assert.deepEqual(body.output_config, { effort: "high" });
    assert.equal("budget_tokens" in (body.thinking ?? {}), false);
  });

  test("claude-haiku-4-5 uses standard budget thinking", async () => {
    const body = await capturePayload(modelFor("anthropic.claude-haiku-4-5"), {
      reasoning: "medium",
      maxTokens: 4096,
    });
    assert.ok(lastUrl);
    const parsedUrl = new URL(lastUrl);
    assert.equal(parsedUrl.origin, ROOT);
    assert.equal(parsedUrl.pathname, "/anthropic/v1/messages");
    assert.equal(body.thinking?.type, "enabled");
    assert.equal(typeof body.thinking?.budget_tokens, "number");
  });
});

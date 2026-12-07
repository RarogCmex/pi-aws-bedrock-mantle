/**
 * Fake-pi entry test: verifies extension registration and error hooks.
 */

import assert from "node:assert/strict";
import test, { describe } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import mantleExtension from "../index.ts";
import {
  PROVIDER_ID,
  PROVIDER_NAME,
  US_WEST_2_BASE_URL,
  US_WEST_2_PROVIDER_ID,
  US_WEST_2_PROVIDER_NAME,
} from "../models.ts";

type Handler = (event: any, context?: any) => any;

function fakePi(): { pi: ExtensionAPI; handlers: Map<string, Handler[]>; providers: any[] } {
  const handlers = new Map<string, Handler[]>();
  const providers: any[] = [];
  const pi = {
    on: (event: string, handler: Handler) => {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
      return () => {};
    },
    registerProvider: (provider: any) => {
      providers.push(provider);
    },
    registerCommand: () => {},
  } as unknown as ExtensionAPI;
  return { pi, handlers, providers };
}

function run(
  handlers: Map<string, Handler[]>,
  event: string,
  payload: any,
  context: any = { hasUI: true },
): any {
  let result: any;
  for (const h of handlers.get(event) ?? []) result = h(payload, context);
  return result;
}

describe("extension wiring", () => {
  test("registers aws-bedrock-mantle and aws-bedrock-mantle-us-west-2 providers and hooks", () => {
    const { pi, handlers, providers } = fakePi();
    mantleExtension(pi);
    assert.equal(providers.length, 2);
    assert.equal(providers[0].id, PROVIDER_ID);
    assert.equal(providers[0].name, PROVIDER_NAME);
    assert.equal(providers[1].id, US_WEST_2_PROVIDER_ID);
    assert.equal(providers[1].name, US_WEST_2_PROVIDER_NAME);
    assert.equal(providers[1].baseUrl, US_WEST_2_BASE_URL);
    const grok46 = providers[1].getModels().find((m: any) => m.id === "xai.grok-4.6");
    assert.ok(grok46);
    assert.equal(grok46.provider, US_WEST_2_PROVIDER_ID);
    assert.equal(grok46.baseUrl, `${US_WEST_2_BASE_URL}/openai/v1`);
    assert.deepEqual([...handlers.keys()].sort(), ["message_end", "turn_end"]);
  });

  test("message_end normalizes overflow and clarifies account gating for both Mantle providers", () => {
    const { pi, handlers } = fakePi();
    mantleExtension(pi);

    const overflow = run(handlers, "message_end", {
      message: {
        role: "assistant",
        stopReason: "error",
        provider: PROVIDER_ID,
        errorMessage: "input tokens exceed the model context window",
      },
    });
    assert.match(overflow.message.errorMessage, /^context_length_exceeded: /);

    const gated = run(handlers, "message_end", {
      message: {
        role: "assistant",
        stopReason: "error",
        provider: PROVIDER_ID,
        errorMessage: "openai.gpt-6.2-sol is not available for this account.",
      },
    });
    assert.match(gated.message.errorMessage, /openai\.gpt-6\.2-sol/);

    const westAuth = run(handlers, "message_end", {
      message: {
        role: "assistant",
        stopReason: "error",
        provider: US_WEST_2_PROVIDER_ID,
        errorMessage: "401 Invalid API key",
      },
    });
    assert.match(westAuth.message.errorMessage, /aws-bedrock-mantle-us-west-2/);

    const other = run(handlers, "message_end", {
      message: {
        role: "assistant",
        stopReason: "error",
        provider: "openai",
        errorMessage: "input tokens exceed the model context window",
      },
    });
    assert.equal(other, undefined);
  });

  test("turn_end appends deduped custom_message in TUI and stays silent in print mode", () => {
    const { pi, handlers } = fakePi();
    mantleExtension(pi);

    const headless = run(
      handlers,
      "turn_end",
      {
        outcome: "error",
        entries: [],
        message: {
          role: "assistant",
          stopReason: "error",
          provider: US_WEST_2_PROVIDER_ID,
          errorMessage: "model `xai.grok-4.6` isn't supported on this route",
        },
      },
      { hasUI: false },
    );
    assert.equal(headless, undefined);

    const first = run(handlers, "turn_end", {
      outcome: "error",
      entries: [],
      message: {
        role: "assistant",
        stopReason: "error",
        provider: PROVIDER_ID,
        errorMessage: "model `google.gemma-4-31b` isn't supported on this route",
      },
    });
    assert.equal(first.entries.length, 1);
    assert.equal(first.entries[0].customType, "aws-bedrock-mantle-help");

    const dup = run(handlers, "turn_end", {
      outcome: "error",
      entries: first.entries,
      message: {
        role: "assistant",
        stopReason: "error",
        provider: PROVIDER_ID,
        errorMessage: "model `google.gemma-4-31b` isn't supported on this route",
      },
    });
    assert.equal(dup, undefined);

    const west = run(handlers, "turn_end", {
      outcome: "error",
      entries: [],
      message: {
        role: "assistant",
        stopReason: "error",
        provider: US_WEST_2_PROVIDER_ID,
        errorMessage: "model `xai.grok-4.6` isn't supported on this route",
      },
    });
    assert.equal(west.entries.length, 1);
    assert.equal(west.entries[0].customType, "aws-bedrock-mantle-us-west-2-help");
    assert.match(west.entries[0].content, /aws-bedrock-mantle-us-west-2/);
  });
});

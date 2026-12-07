import assert from "node:assert/strict";
import test, { describe } from "node:test";
import {
  buildOverlay,
  fetchMantleModels,
  parseListedModels,
  resolveEntitlements,
  resolveRefreshRoot,
} from "../discovery.ts";
import { createMemoryGrantStore } from "../grants.ts";

const ROOT = "https://bedrock-mantle.us-east-1.api.aws";

describe("parseListedModels & buildOverlay", () => {
  test("parses chat-usable models, deduplicates, drops non-chat and malformed entries", () => {
    const listed = parseListedModels({
      data: [
        { id: "deepseek.v3.2", status: "available" },
        { id: "deepseek.v3.2", status: "available" },
        { id: "anthropic.claude-fable-5", status: "unavailable" },
        { id: "cohere.embed-v4", status: "available" },
        { id: "openai.whisper-large", status: "available" },
        { id: 123 },
        null,
      ],
    });
    assert.deepEqual(listed, [
      { id: "deepseek.v3.2", listedAvailable: true },
      { id: "anthropic.claude-fable-5", listedAvailable: false },
    ]);
  });

  test("buildOverlay emits only ids missing from curated catalog", () => {
    const overlay = buildOverlay(
      ["deepseek.v3.2", "google.gemma-4-99b", "deepseek.v4"],
      ROOT,
      undefined,
      "aws-bedrock-mantle-us-west-2",
    );
    assert.deepEqual(
      overlay.map((m) => [m.id, m.provider, m.api, m.baseUrl]),
      [
        ["google.gemma-4-99b", "aws-bedrock-mantle-us-west-2", "openai-responses", `${ROOT}/openai/v1`],
        ["deepseek.v4", "aws-bedrock-mantle-us-west-2", "openai-completions", `${ROOT}/v1`],
      ],
    );
  });

  test("resolveRefreshRoot normalizes context.baseUrl override", () => {
    assert.equal(
      resolveRefreshRoot({ baseUrl: "https://bedrock-mantle.us-west-2.api.aws/v1/" } as never, ROOT),
      "https://bedrock-mantle.us-west-2.api.aws",
    );
    assert.equal(resolveRefreshRoot({} as never, ROOT), ROOT);
  });
});

describe("resolveEntitlements & fetchMantleModels", () => {
  test("queries GET /v1/models/{id} and records only account-available models", async () => {
    const store = createMemoryGrantStore();
    const fakeFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === `${ROOT}/v1/models`) {
        return new Response(
          JSON.stringify({
            data: [
              { id: "deepseek.v3.2", status: "available" },
              { id: "anthropic.claude-opus-4-7", status: "available" },
              { id: "vendor.new-model", status: "available" },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/deepseek.v3.2")) {
        return new Response(JSON.stringify({ id: "deepseek.v3.2", status: "available" }), {
          status: 200,
        });
      }
      if (url.endsWith("/anthropic.claude-opus-4-7")) {
        return new Response(
          JSON.stringify({
            id: "anthropic.claude-opus-4-7",
            status: "unavailable",
            status_reason: "anthropic.claude-opus-4-7 is not available for this account.",
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/vendor.new-model")) {
        return new Response(JSON.stringify({ id: "vendor.new-model", status: "available" }), {
          status: 200,
        });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const overlay = await fetchMantleModels(
      ROOT,
      {
        credential: { type: "api_key", key: "ABSK-test" },
        allowNetwork: true,
        signal: new AbortController().signal,
      } as never,
      5_000,
      store,
      fakeFetch,
    );

    assert.deepEqual(store.lookup("ABSK-test", ROOT)?.ids, [
      "deepseek.v3.2",
      "vendor.new-model",
    ]);
    assert.deepEqual(
      overlay.map((m) => m.id),
      ["vendor.new-model"],
    );
  });

  test("handles 403/404 and transient failures in detail checks cleanly", async () => {
    const out = await resolveEntitlements(
      [
        { id: "a", listedAvailable: true },
        { id: "b", listedAvailable: true },
        { id: "c", listedAvailable: true },
      ],
      ROOT,
      "k",
      new AbortController().signal,
      (async (input: RequestInfo | URL) => {
        const u = String(input);
        if (u.endsWith("/a")) return new Response("forbidden", { status: 403 });
        if (u.endsWith("/b")) return new Response("boom", { status: 500 });
        return new Response(JSON.stringify({ status: "available" }), { status: 200 });
      }) as typeof fetch,
    );
    assert.deepEqual(out.availableIds, ["b", "c"]);
    assert.deepEqual(out.unavailableIds, ["a"]);
  });

  test("returns [] without touching network when allowNetwork=false or aborted or HTTP error", async () => {
    const store = createMemoryGrantStore();
    const ac = new AbortController();
    ac.abort();

    assert.deepEqual(
      await fetchMantleModels(
        ROOT,
        { credential: { type: "api_key", key: "k" }, allowNetwork: false, signal: new AbortController().signal } as never,
        5_000,
        store,
      ),
      [],
    );
    assert.deepEqual(
      await fetchMantleModels(
        ROOT,
        { credential: { type: "api_key", key: "k" }, allowNetwork: true, signal: ac.signal } as never,
        5_000,
        store,
      ),
      [],
    );
    assert.deepEqual(
      await fetchMantleModels(
        ROOT,
        { credential: { type: "api_key", key: "k" }, allowNetwork: true, signal: new AbortController().signal } as never,
        5_000,
        store,
        (async () => new Response("unauthorized", { status: 401 })) as typeof fetch,
      ),
      [],
    );
    assert.equal(store.lookup("k", ROOT), undefined);
  });
});

import assert from "node:assert/strict";
import test, { describe } from "node:test";
import type { ProviderAuthInteraction, ProviderStreams } from "@earendil-works/pi-ai";
import { createMemoryGrantStore } from "../grants.ts";
import { PROVIDER_ID, US_WEST_2_BASE_URL, US_WEST_2_PROVIDER_ID } from "../models.ts";
import {
  buildMantleProvider,
  mantleApiKeyAuth,
  probeMantleKey,
  resolveEffectiveKey,
  US_WEST_2_API_KEY_ENV_VARS,
} from "../provider.ts";

const ROOT = "https://bedrock-mantle.us-east-1.api.aws";

function fakeInteraction(notifications: string[], entered = "ABSK-secret-1"): ProviderAuthInteraction {
  return {
    signal: new AbortController().signal,
    prompt: async () => entered,
    notify: (info: { message?: string }) => {
      if (info.message) notifications.push(info.message);
    },
  } as unknown as ProviderAuthInteraction;
}

const dummyStreams = (): ProviderStreams => ({
  stream: (() => {
    throw new Error("unused");
  }) as never,
  streamSimple: (() => {
    throw new Error("unused");
  }) as never,
});

describe("probeMantleKey & mantleApiKeyAuth", () => {
  test("probeMantleKey separates listed vs account-available vs account-gated models", async () => {
    const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      assert.equal((init?.headers as Record<string, string>)?.Authorization, "Bearer k1");
      const url = String(input);
      if (url === `${ROOT}/v1/models`) {
        return new Response(
          JSON.stringify({
            data: [
              { id: "deepseek.v3.2", status: "available" },
              { id: "anthropic.claude-opus-4-7", status: "available" },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/deepseek.v3.2")) {
        return new Response(JSON.stringify({ status: "available" }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: "unavailable" }), { status: 200 });
    }) as typeof fetch;

    const result = await probeMantleKey("k1", ROOT, 5_000, fakeFetch);
    assert.deepEqual(result, {
      ok: true,
      status: 200,
      listed: 2,
      available: 1,
      unavailable: 1,
      sample: ["deepseek.v3.2"],
      availableIds: ["deepseek.v3.2"],
    });

    const rejected = await probeMantleKey(
      "bad",
      ROOT,
      5_000,
      (async () => new Response("denied", { status: 401 })) as typeof fetch,
    );
    assert.equal(rejected.ok, false);
    assert.equal(rejected.status, 401);
  });

  test("login rejects 401, saves with notice when offline, and records grants on 200", async () => {
    const auth401 = mantleApiKeyAuth(
      ROOT,
      (async () => new Response("nope", { status: 401 })) as typeof fetch,
    );
    await assert.rejects(() => auth401.login!(fakeInteraction([])), /rejected the key/);

    const offlineNotes: string[] = [];
    const authOffline = mantleApiKeyAuth(
      ROOT,
      (async () => {
        throw new Error("ENOTFOUND");
      }) as typeof fetch,
    );
    const offlineCred = await authOffline.login!(fakeInteraction(offlineNotes));
    assert.equal((offlineCred as { key: string }).key, "ABSK-secret-1");
    assert.ok(offlineNotes.some((m) => m.includes("Saving key anyway")));

    const store = createMemoryGrantStore();
    const okNotes: string[] = [];
    const authOk = mantleApiKeyAuth(
      ROOT,
      (async (input: RequestInfo | URL) => {
        const u = String(input);
        if (u === `${ROOT}/v1/models`) {
          return new Response(
            JSON.stringify({
              data: [
                { id: "deepseek.v3.2", status: "available" },
                { id: "openai.gpt-6.2-sol", status: "available" },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ status: u.endsWith("/deepseek.v3.2") ? "available" : "unavailable" }),
          { status: 200 },
        );
      }) as typeof fetch,
      store,
    );
    await authOk.login!(fakeInteraction(okNotes));
    assert.deepEqual(store.lookup("ABSK-secret-1", ROOT)?.ids, ["deepseek.v3.2"]);
    assert.ok(okNotes.some((m) => m.includes("1/2 models available (1 account-gated hidden)")));
  });

  test("resolveEffectiveKey prefers stored credential over env vars and fallback key", () => {
    assert.equal(
      resolveEffectiveKey(
        { type: "api_key", key: " stored-k " },
        () => "env-k",
      ),
      "stored-k",
    );
    assert.equal(
      resolveEffectiveKey(undefined, (k) => (k === "AWS_BEARER_TOKEN_BEDROCK" ? " bearer-k " : undefined)),
      "bearer-k",
    );
    assert.equal(
      resolveEffectiveKey(undefined, (k) => (k === "BEDROCK_MANTLE_API_KEY" ? " mantle-k " : undefined)),
      "mantle-k",
    );
    assert.equal(
      resolveEffectiveKey(
        undefined,
        (k) =>
          k === "BEDROCK_MANTLE_US_WEST_2_API_KEY"
            ? " west-k "
            : k === "AWS_BEARER_TOKEN_BEDROCK"
              ? " bearer-k "
              : undefined,
        US_WEST_2_API_KEY_ENV_VARS,
        () => "fallback-k",
      ),
      "west-k",
    );
    assert.equal(
      resolveEffectiveKey(undefined, () => undefined, US_WEST_2_API_KEY_ENV_VARS, () => " fallback-k "),
      "fallback-k",
    );
  });

  test("mantleApiKeyAuth resolve falls back to shared primary credential when regional key is absent", async () => {
    const auth = mantleApiKeyAuth(US_WEST_2_BASE_URL, undefined, undefined, undefined, {
      envVars: US_WEST_2_API_KEY_ENV_VARS,
      readFallbackKey: () => " ABSK-shared ",
    });

    const fromFallback = await auth.resolve!({
      ctx: { env: async () => undefined, fileExists: async () => false },
      credential: undefined,
      signal: new AbortController().signal,
    });
    assert.equal(fromFallback?.auth.apiKey, "ABSK-shared");

    const fromOwn = await auth.resolve!({
      ctx: { env: async () => undefined, fileExists: async () => false },
      credential: { type: "api_key", key: " ABSK-own " },
      signal: new AbortController().signal,
    });
    assert.equal(fromOwn?.auth.apiKey, "ABSK-own");
  });
});

describe("buildMantleProvider scoping", () => {
  test("passes full catalog before observation, scopes filterModels and getModels once recorded", () => {
    const store = createMemoryGrantStore();
    const provider = buildMantleProvider(
      {
        "openai-completions": dummyStreams(),
        "openai-responses": dummyStreams(),
        "anthropic-messages": dummyStreams(),
      },
      ROOT,
      store,
    );
    assert.equal(provider.id, PROVIDER_ID);

    const allBefore = provider.getModels();
    assert.ok(allBefore.length >= 65);

    store.record("ABSK-user", ROOT, ["deepseek.v3.2", "google.gemma-4-31b"]);
    const filtered = provider.filterModels!(allBefore, { type: "api_key", key: "ABSK-user" });
    assert.deepEqual(
      filtered.map((m) => m.id),
      ["deepseek.v3.2", "google.gemma-4-31b"],
    );
    assert.deepEqual(
      provider.getModels().map((m) => m.id),
      ["deepseek.v3.2", "google.gemma-4-31b"],
    );
    assert.deepEqual(
      provider.getAllModels!().map((m) => m.id),
      ["deepseek.v3.2", "google.gemma-4-31b"],
    );
  });

  test("regional us-west-2 provider isolates grants from us-east-1 and stamps its provider id", () => {
    const store = createMemoryGrantStore();
    store.record("ABSK-user", ROOT, ["deepseek.v3.2"]);
    store.record("ABSK-user", US_WEST_2_BASE_URL, ["xai.grok-4.6"]);

    const west = buildMantleProvider(
      {
        "openai-completions": dummyStreams(),
        "openai-responses": dummyStreams(),
        "anthropic-messages": dummyStreams(),
      },
      US_WEST_2_BASE_URL,
      store,
      {
        id: US_WEST_2_PROVIDER_ID,
        name: "AWS Bedrock Mantle (US West 2)",
        envVars: US_WEST_2_API_KEY_ENV_VARS,
        readFallbackKey: () => "ABSK-user",
      },
    );

    assert.equal(west.id, US_WEST_2_PROVIDER_ID);
    const filtered = west.filterModels!(west.getModels(), undefined);
    assert.deepEqual(
      filtered.map((m) => [m.id, m.provider, m.baseUrl]),
      [["xai.grok-4.6", US_WEST_2_PROVIDER_ID, `${US_WEST_2_BASE_URL}/openai/v1`]],
    );
  });
});

import assert from "node:assert/strict";
import test, { describe } from "node:test";
import { clarifyMantleError, normalizeOverflowError } from "../errors.ts";

describe("normalizeOverflowError", () => {
  test("prepends context_length_exceeded marker on overflow phrasings", () => {
    for (const msg of [
      "maximum context length is 131072 tokens, however you requested 140000",
      "prompt is too long: 210000 tokens > 200000 maximum",
      "input tokens exceed the model context window",
      "request size exceeds limit",
    ]) {
      const normalized = normalizeOverflowError(msg);
      assert.ok(normalized?.startsWith("context_length_exceeded: "), msg);
    }
  });

  test("does not rewrite already-marked errors or rate-limit / quota messages", () => {
    assert.equal(normalizeOverflowError("context_length_exceeded: already marked"), null);
    assert.equal(normalizeOverflowError("429 Too many requests: TPM limit exceeded"), null);
    assert.equal(normalizeOverflowError("ThrottlingException: Rate limit exceeded"), null);
    assert.equal(normalizeOverflowError("Service quota exceeded for tokens per minute"), null);
    assert.equal(normalizeOverflowError(""), null);
  });
});

describe("clarifyMantleError", () => {
  test("explains per-account model gating", () => {
    const out = clarifyMantleError(
      "anthropic.claude-opus-4-7 is not available for this account. You can explore other available models on Amazon Bedrock.",
    );
    assert.match(out ?? "", /anthropic\.claude-opus-4-7/);
    assert.match(out ?? "", /GET \/v1\/models\/\{id\}/);
  });

  test("explains route / prefix mismatches", () => {
    const out = clarifyMantleError("model `google.gemma-4-31b` isn't supported on this route");
    assert.match(out ?? "", /\/openai\/v1/);
    assert.match(out ?? "", /google\.gemma-4-31b/);

    const apiOut = clarifyMantleError("The model 'deepseek.v3.2' does not support the '/v1/responses' API");
    assert.match(apiOut ?? "", /deepseek\.v3\.2/);
  });

  test("explains ABSK / CallWithBearerToken auth rejections", () => {
    const out = clarifyMantleError(
      "User is not authorized to perform: bedrock-mantle:CallWithBearerToken",
    );
    assert.match(out ?? "", /AWS_BEARER_TOKEN_BEDROCK/);
    assert.match(out ?? "", /\/login aws-bedrock-mantle/);
    assert.match(out ?? "", /CallWithBearerToken/);

    const westOut = clarifyMantleError(
      "401 Invalid API key",
      "aws-bedrock-mantle-us-west-2",
    );
    assert.match(westOut ?? "", /aws-bedrock-mantle-us-west-2/);
    assert.match(westOut ?? "", /\/login aws-bedrock-mantle-us-west-2/);
  });

  test("returns undefined for unrelated errors", () => {
    assert.equal(clarifyMantleError("upstream timeout after 30s"), undefined);
  });
});

import assert from "node:assert/strict";
import test from "node:test";

test("globalThis.fetch throws when offline guard is active", async () => {
  await assert.rejects(
    () => fetch("https://bedrock-mantle.us-east-1.api.aws/v1/models"),
    /network blocked/,
  );
});

import assert from "node:assert/strict";
import test, { describe } from "node:test";
import { CATALOG, CATALOG_BY_ID } from "../catalog.ts";

describe("catalog invariants", () => {
  test("has unique non-empty ids and expected entry count", () => {
    assert.ok(CATALOG.length >= 65, `expected >= 65 catalog entries, got ${CATALOG.length}`);
    assert.equal(CATALOG_BY_ID.size, CATALOG.length);
    for (const entry of CATALOG) {
      assert.ok(entry.id.trim().length > 0);
      assert.ok(entry.name.trim().length > 0);
    }
  });

  test("contextWindow, maxTokens, input, and cost are valid", () => {
    for (const entry of CATALOG) {
      assert.ok(entry.contextWindow > 0, `${entry.id} contextWindow`);
      assert.ok(entry.maxTokens > 0, `${entry.id} maxTokens`);
      assert.ok(
        entry.maxTokens <= entry.contextWindow,
        `${entry.id} maxTokens (${entry.maxTokens}) > contextWindow (${entry.contextWindow})`,
      );
      assert.ok(entry.input.includes("text"), `${entry.id} supports text input`);
      assert.ok(entry.cost.input >= 0 && entry.cost.output >= 0, `${entry.id} non-negative cost`);
      assert.ok(entry.cost.cacheRead >= 0 && entry.cost.cacheWrite >= 0, `${entry.id} cache cost`);
    }
  });

  test("surface routing matches AWS Mantle documentation", () => {
    for (const entry of CATALOG) {
      if (entry.id.startsWith("anthropic.")) {
        assert.equal(entry.surface, "anthropic-messages", entry.id);
      } else if (entry.id.startsWith("openai.gpt-oss-")) {
        assert.equal(entry.surface, "v1-responses", entry.id);
      } else if (
        entry.id.startsWith("google.gemma-4-") ||
        entry.id.startsWith("xai.grok-") ||
        entry.id.startsWith("openai.gpt-5") ||
        entry.id.startsWith("openai.gpt-6")
      ) {
        assert.equal(entry.surface, "openai-v1-responses", entry.id);
      } else {
        assert.equal(entry.surface, "v1-chat", entry.id);
      }
    }
  });

  test("adaptive Claude models enforce forceAdaptive", () => {
    for (const id of [
      "anthropic.claude-opus-4-7",
      "anthropic.claude-opus-4-8",
      "anthropic.claude-sonnet-5",
      "anthropic.claude-opus-5",
      "anthropic.claude-opus-5-5",
      "anthropic.claude-fable-5",
    ]) {
      const entry = CATALOG_BY_ID.get(id);
      assert.ok(entry, id);
      assert.equal(entry.thinking.kind, "anthropic");
      if (entry.thinking.kind === "anthropic") {
        assert.equal(entry.thinking.forceAdaptive, true, id);
      }
    }
  });
});

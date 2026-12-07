import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { describe } from "node:test";
import {
  createFileGrantStore,
  createMemoryGrantStore,
  filterModelsByGrants,
  grantScopeKey,
  keyFingerprint,
  MAX_CACHED_SCOPES,
} from "../grants.ts";

const ROOT_EAST = "https://bedrock-mantle.us-east-1.api.aws";
const ROOT_WEST = "https://bedrock-mantle.us-west-2.api.aws";

describe("grants store & filtering", () => {
  test("scopes by key fingerprint and normalized gateway root without storing raw key", () => {
    const store = createMemoryGrantStore();
    const secret = "ABSK-super-secret-token-value";
    store.record(secret, `${ROOT_EAST}/v1/`, ["deepseek.v3.2", "google.gemma-4-31b"]);

    assert.equal(store.lookup(secret, ROOT_EAST)?.ids.length, 2);
    assert.equal(store.lookup(secret, ROOT_WEST), undefined);
    assert.ok(!grantScopeKey(secret, ROOT_EAST).includes(secret));
    assert.equal(keyFingerprint(secret).length, 32);
  });

  test("optimistic pass-through when unobserved, strict filtering when recorded", () => {
    const store = createMemoryGrantStore();
    const models = [
      { id: "deepseek.v3.2" },
      { id: "anthropic.claude-opus-4-7" },
      { id: "xai.grok-4.6" },
    ];

    assert.equal(filterModelsByGrants(models, undefined, ROOT_EAST, store).length, 3);
    assert.equal(filterModelsByGrants(models, "k1", ROOT_EAST, store).length, 3);

    store.record("k1", ROOT_EAST, ["deepseek.v3.2"]);
    assert.deepEqual(
      filterModelsByGrants(models, "k1", ROOT_EAST, store).map((m) => m.id),
      ["deepseek.v3.2"],
    );

    // empty grant set hides all models
    store.record("k2", ROOT_EAST, []);
    assert.deepEqual(filterModelsByGrants(models, "k2", ROOT_EAST, store), []);
  });

  test("file store persists atomically without raw key, evicts oldest, survives corrupt JSON", () => {
    const dir = mkdtempSync(join(tmpdir(), "mantle-grants-"));
    try {
      const file = join(dir, "grants.json");
      writeFileSync(file, "{corrupt json", "utf8");
      const store = createFileGrantStore(file);
      const rawKey = "ABSK-never-write-me-plain";
      store.record(rawKey, ROOT_EAST, ["deepseek.v3.2"]);

      const disk = readFileSync(file, "utf8");
      assert.ok(!disk.includes(rawKey), "raw key must never appear on disk");

      const reloaded = createFileGrantStore(file);
      assert.deepEqual(reloaded.lookup(rawKey, ROOT_EAST)?.ids, ["deepseek.v3.2"]);

      for (let i = 0; i < MAX_CACHED_SCOPES + 4; i++) {
        reloaded.record(`k-${i}`, ROOT_EAST, [`m-${i}`]);
      }
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      assert.ok(Object.keys(parsed.scopes).length <= MAX_CACHED_SCOPES);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

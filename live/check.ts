/**
 * Manual live verification against AWS Bedrock Mantle.
 *
 * Reads credentials from (in order):
 *   1. AWS_BEARER_TOKEN_BEDROCK / BEDROCK_MANTLE_API_KEY env vars
 *   2. ./secret.env or ./live/secret.env (gitignored)
 *   3. ~/.pi/agent/auth.json (`aws-bedrock-mantle` / `aws-bedrock-mantle-us-west-2`) if present
 *   4. ~/.pi/agent/models.json (`providers["bedrock-mantle"].apiKey`) if present
 *
 * Usage:
 *   node live/check.ts --no-smoke   # $0: region listings + GET /v1/models/{id} entitlement audit
 *   node live/check.ts              # + minimal 1-word inference smoke on available surfaces
 */

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATALOG_BY_ID } from "../catalog.ts";
import { fetchMantleModels } from "../discovery.ts";
import { createMemoryGrantStore, filterModelsByGrants } from "../grants.ts";
import {
  buildModels,
  PROVIDER_ID,
  resolveGatewayRoot,
  resolveUsWest2GatewayRoot,
  US_WEST_2_PROVIDER_ID,
} from "../models.ts";
import { probeMantleKey } from "../provider.ts";

function resolveLiveKey(): string {
  for (const name of [
    "BEDROCK_MANTLE_US_WEST_2_API_KEY",
    "AWS_BEARER_TOKEN_BEDROCK",
    "BEDROCK_MANTLE_API_KEY",
  ]) {
    const v = process.env[name]?.trim();
    if (v) return v;
  }
  const here = dirname(fileURLToPath(import.meta.url));
  for (const p of [join(here, "secret.env"), join(here, "..", "secret.env")]) {
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, "utf8").split("\n")) {
      const m = /^(?:AWS_BEARER_TOKEN_BEDROCK|BEDROCK_MANTLE_API_KEY|API_KEY)=(.*)$/.exec(
        line.trim(),
      );
      if (m?.[1]?.trim()) return m[1].trim();
    }
  }
  const authJson = join(homedir(), ".pi", "agent", "auth.json");
  if (existsSync(authJson)) {
    try {
      const parsed = JSON.parse(readFileSync(authJson, "utf8"));
      for (const id of [PROVIDER_ID, US_WEST_2_PROVIDER_ID]) {
        const k = parsed?.[id]?.key;
        if (typeof k === "string" && k.trim()) return k.trim();
      }
    } catch {
      /* ignore */
    }
  }
  const modelsJson = join(homedir(), ".pi", "agent", "models.json");
  if (existsSync(modelsJson)) {
    try {
      const parsed = JSON.parse(readFileSync(modelsJson, "utf8"));
      const k = parsed?.providers?.["bedrock-mantle"]?.apiKey;
      if (typeof k === "string" && k.trim()) return k.trim();
    } catch {
      /* ignore */
    }
  }
  throw new Error("No Mantle key found in env, secret.env, auth.json, or models.json");
}

async function smokeRoundtrip(root: string, key: string, id: string): Promise<string> {
  const entry = CATALOG_BY_ID.get(id);
  if (!entry) return `${id}: not in catalog`;
  if (entry.surface === "v1-chat") {
    const res = await fetch(`${root}/v1/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: id,
        messages: [{ role: "user", content: "Reply with one word: pong" }],
        max_completion_tokens: 32,
      }),
    });
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; error?: unknown };
    return `${id} (v1-chat): http=${res.status} content=${JSON.stringify(body.choices?.[0]?.message?.content ?? null)}`;
  }
  const prefix = entry.surface === "openai-v1-responses" ? "/openai/v1" : "/v1";
  const res = await fetch(`${root}${prefix}/responses`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: id,
      input: "Reply with one word: pong",
      max_output_tokens: 32,
      store: false,
    }),
  });
  const body = (await res.json()) as { output_text?: string; output?: unknown[]; error?: unknown };
  return `${id} (${entry.surface}): http=${res.status} output=${JSON.stringify(body.output_text ?? body.output?.[0] ?? null)}`;
}

async function checkTarget(label: string, providerId: string, root: string, key: string, noSmoke: boolean) {
  console.log(`\n[${label}] gateway root: ${root}`);

  const probe = await probeMantleKey(key, root);
  console.log(
    `probe: http=${probe.status} listed=${probe.listed} available=${probe.available} unavailable=${probe.unavailable}`,
  );
  console.log(`sample available: ${probe.sample.join(", ")}`);

  const store = createMemoryGrantStore();
  const overlay = await fetchMantleModels(
    root,
    {
      credential: { type: "api_key", key },
      allowNetwork: true,
      signal: new AbortController().signal,
    } as never,
    12_000,
    store,
    fetch,
    { providerId },
  );
  const all = [...buildModels(root, providerId), ...overlay];
  const visible = filterModelsByGrants(all, key, root, store);
  const hasGrok46 = visible.some((m) => m.id === "xai.grok-4.6");
  console.log(
    `catalog=${all.length} visible=${visible.length} grok-4.6=${hasGrok46} overlay=${overlay.length} (${overlay.map((m) => m.id).join(", ") || "none"})`,
  );

  if (!noSmoke) {
    for (const id of ["google.gemma-3-4b-it", "openai.gpt-oss-20b", "google.gemma-4-e2b", "xai.grok-4.6"]) {
      if (visible.some((m) => m.id === id)) {
        console.log(await smokeRoundtrip(root, key, id));
      }
    }
  }
}

async function main() {
  const noSmoke = process.argv.includes("--no-smoke");
  const key = resolveLiveKey();
  const primaryRoot = resolveGatewayRoot();
  const west2Root = resolveUsWest2GatewayRoot();

  await checkTarget(PROVIDER_ID, PROVIDER_ID, primaryRoot, key, noSmoke);
  if (west2Root !== primaryRoot) {
    await checkTarget(US_WEST_2_PROVIDER_ID, US_WEST_2_PROVIDER_ID, west2Root, key, noSmoke);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import assert from "node:assert/strict";
import test, { describe } from "node:test";
import { CATALOG_BY_ID } from "../catalog.ts";
import {
  buildModels,
  DEFAULT_REGION,
  entryToModel,
  inferSurfaceForUnknownId,
  normalizeGatewayRoot,
  PROVIDER_ID,
  resolveGatewayRoot,
  resolveRegion,
  resolveUsWest2GatewayRoot,
  surfaceBaseUrl,
  surfaceToApi,
  unknownIdToModel,
  US_WEST_2_BASE_URL,
  US_WEST_2_PROVIDER_ID,
} from "../models.ts";

describe("region & gateway URL resolution", () => {
  test("resolveRegion follows BEDROCK_MANTLE_REGION > AWS_REGION > AWS_DEFAULT_REGION > default", () => {
    assert.equal(resolveRegion(() => undefined), DEFAULT_REGION);
    assert.equal(
      resolveRegion((k) => (k === "AWS_DEFAULT_REGION" ? "eu-central-1" : undefined)),
      "eu-central-1",
    );
    assert.equal(
      resolveRegion((k) =>
        k === "AWS_REGION" ? "us-west-2" : k === "AWS_DEFAULT_REGION" ? "eu-central-1" : undefined,
      ),
      "us-west-2",
    );
    assert.equal(
      resolveRegion((k) =>
        k === "BEDROCK_MANTLE_REGION"
          ? "ap-northeast-1"
          : k === "AWS_REGION"
            ? "us-west-2"
            : undefined,
      ),
      "ap-northeast-1",
    );
  });

  test("normalizeGatewayRoot strips surface suffixes and trailing slashes", () => {
    assert.equal(
      normalizeGatewayRoot("https://bedrock-mantle.us-east-1.api.aws/v1/"),
      "https://bedrock-mantle.us-east-1.api.aws",
    );
    assert.equal(
      normalizeGatewayRoot("https://bedrock-mantle.us-east-1.api.aws/openai/v1"),
      "https://bedrock-mantle.us-east-1.api.aws",
    );
    assert.equal(
      normalizeGatewayRoot("https://bedrock-mantle.us-east-1.api.aws/anthropic/v1/messages"),
      "https://bedrock-mantle.us-east-1.api.aws",
    );
    assert.equal(
      normalizeGatewayRoot("https://bedrock-mantle.us-east-1.api.aws/anthropic"),
      "https://bedrock-mantle.us-east-1.api.aws",
    );
  });

  test("resolveGatewayRoot prefers BEDROCK_MANTLE_BASE_URL over region", () => {
    assert.equal(
      resolveGatewayRoot((k) =>
        k === "BEDROCK_MANTLE_BASE_URL" ? "https://proxy.example.com/v1/" : "us-west-2",
      ),
      "https://proxy.example.com",
    );
    assert.equal(
      resolveGatewayRoot((k) => (k === "AWS_REGION" ? "us-west-2" : undefined)),
      "https://bedrock-mantle.us-west-2.api.aws",
    );
  });

  test("resolveUsWest2GatewayRoot defaults to us-west-2 and honors BEDROCK_MANTLE_US_WEST_2_BASE_URL", () => {
    assert.equal(resolveUsWest2GatewayRoot(() => undefined), US_WEST_2_BASE_URL);
    assert.equal(
      resolveUsWest2GatewayRoot((k) =>
        k === "BEDROCK_MANTLE_US_WEST_2_BASE_URL"
          ? "https://oregon-proxy.example.com/openai/v1/"
          : undefined,
      ),
      "https://oregon-proxy.example.com",
    );
  });

  test("surfaceBaseUrl and surfaceToApi map all four surfaces accurately", () => {
    const root = "https://bedrock-mantle.us-east-1.api.aws";
    assert.equal(surfaceBaseUrl(root, "v1-chat"), `${root}/v1`);
    assert.equal(surfaceBaseUrl(root, "v1-responses"), `${root}/v1`);
    assert.equal(surfaceBaseUrl(root, "openai-v1-responses"), `${root}/openai/v1`);
    assert.equal(surfaceBaseUrl(root, "anthropic-messages"), `${root}/anthropic`);

    assert.equal(surfaceToApi("v1-chat"), "openai-completions");
    assert.equal(surfaceToApi("v1-responses"), "openai-responses");
    assert.equal(surfaceToApi("openai-v1-responses"), "openai-responses");
    assert.equal(surfaceToApi("anthropic-messages"), "anthropic-messages");
  });
});

describe("entryToModel & unknownIdToModel", () => {
  test("pins compat flags explicitly per surface", () => {
    const root = "https://bedrock-mantle.us-east-1.api.aws";
    const deepseek = entryToModel(CATALOG_BY_ID.get("deepseek.v3.2")!, root);
    assert.equal(deepseek.provider, PROVIDER_ID);
    assert.equal(deepseek.api, "openai-completions");
    assert.equal(deepseek.baseUrl, `${root}/v1`);
    assert.equal((deepseek.compat as any)?.supportsStore, false);
    assert.equal((deepseek.compat as any)?.supportsDeveloperRole, false);
    assert.equal((deepseek.compat as any)?.supportsReasoningEffort, false);

    const nemotron = entryToModel(CATALOG_BY_ID.get("nvidia.nemotron-super-3-120b")!, root);
    assert.equal((nemotron.compat as any)?.supportsReasoningEffort, true);
    assert.deepEqual(nemotron.thinkingLevelMap, {
      off: "none",
      minimal: null,
      low: "low",
      medium: "medium",
      high: "high",
    });

    const gemma4 = entryToModel(CATALOG_BY_ID.get("google.gemma-4-31b")!, root);
    assert.equal(gemma4.api, "openai-responses");
    assert.equal(gemma4.baseUrl, `${root}/openai/v1`);

    const gptOss = entryToModel(CATALOG_BY_ID.get("openai.gpt-oss-120b")!, root);
    assert.equal(gptOss.api, "openai-responses");
    assert.equal(gptOss.baseUrl, `${root}/v1`);

    const opus47 = entryToModel(CATALOG_BY_ID.get("anthropic.claude-opus-4-7")!, root);
    assert.equal(opus47.api, "anthropic-messages");
    assert.equal(opus47.baseUrl, `${root}/anthropic`);
    assert.equal((opus47.compat as any)?.forceAdaptiveThinking, true);
  });

  test("buildModels produces full catalog and unknownIdToModel infers routes", () => {
    const models = buildModels(US_WEST_2_BASE_URL, US_WEST_2_PROVIDER_ID);
    assert.ok(models.length >= 65);
    assert.ok(models.every((m) => m.baseUrl.startsWith(US_WEST_2_BASE_URL)));
    assert.ok(models.every((m) => m.provider === US_WEST_2_PROVIDER_ID));
    const grok46 = models.find((m) => m.id === "xai.grok-4.6");
    assert.ok(grok46);
    assert.equal(grok46.baseUrl, `${US_WEST_2_BASE_URL}/openai/v1`);

    assert.equal(inferSurfaceForUnknownId("anthropic.claude-sonnet-6"), "anthropic-messages");
    assert.equal(inferSurfaceForUnknownId("google.gemma-4-99b"), "openai-v1-responses");
    assert.equal(inferSurfaceForUnknownId("xai.grok-5"), "openai-v1-responses");
    assert.equal(inferSurfaceForUnknownId("openai.gpt-6.5"), "openai-v1-responses");
    assert.equal(inferSurfaceForUnknownId("openai.gpt-oss-400b"), "v1-responses");
    assert.equal(inferSurfaceForUnknownId("deepseek.v4"), "v1-chat");

    const novel = unknownIdToModel(
      "google.gemma-4-99b",
      US_WEST_2_BASE_URL,
      US_WEST_2_PROVIDER_ID,
    );
    assert.equal(novel.provider, US_WEST_2_PROVIDER_ID);
    assert.equal(novel.api, "openai-responses");
    assert.equal(novel.baseUrl, `${US_WEST_2_BASE_URL}/openai/v1`);
    assert.deepEqual(novel.input, ["text", "image"]);
  });
});

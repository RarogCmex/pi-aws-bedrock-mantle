/**
 * AWS Bedrock Mantle provider extension for pi.
 *
 * Keeps all `@earendil-works/pi-ai` compat imports isolated in this entrypoint
 * so every domain module (`catalog.ts`, `models.ts`, `grants.ts`, `discovery.ts`,
 * `errors.ts`, `provider.ts`) imports cleanly under plain Node.
 */

import {
  anthropicMessagesApi,
  openAICompletionsApi,
  openAIResponsesApi,
} from "@earendil-works/pi-ai";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clarifyMantleError, normalizeOverflowError } from "./errors.ts";
import { createFileGrantStore } from "./grants.ts";
import {
  ALL_PROVIDER_IDS,
  PROVIDER_ID,
  resolveGatewayRoot,
  resolveUsWest2GatewayRoot,
  US_WEST_2_PROVIDER_ID,
  US_WEST_2_PROVIDER_NAME,
} from "./models.ts";
import {
  buildMantleProvider,
  US_WEST_2_API_KEY_ENV_VARS,
  type MantleApis,
} from "./provider.ts";

function readPrimaryStoredKey(authFilePath: string): string | undefined {
  try {
    const parsed = JSON.parse(readFileSync(authFilePath, "utf8")) as Record<
      string,
      { type?: unknown; key?: unknown }
    >;
    const entry = parsed?.[PROVIDER_ID];
    if (entry?.type === "api_key" && typeof entry.key === "string" && entry.key.trim()) {
      return entry.key.trim();
    }
  } catch {
    /* missing or unreadable auth.json */
  }
  return undefined;
}

export default function (pi: ExtensionAPI) {
  pi.on("message_end", (event) => {
    const message = event.message;
    if (message.role !== "assistant") return;
    if (message.stopReason !== "error") return;
    if (!ALL_PROVIDER_IDS.has(message.provider ?? "")) return;

    const raw = message.errorMessage ?? "";
    const overflow = normalizeOverflowError(raw);
    if (overflow) return { message: { ...message, errorMessage: overflow } };

    const clarified = clarifyMantleError(raw, message.provider);
    if (!clarified) return;
    return { message: { ...message, errorMessage: clarified } };
  });

  pi.on("turn_end", (event, ctx) => {
    if (!ctx?.hasUI) return;
    if (event.outcome !== "error") return;
    const msg = event.message as unknown as {
      role: string;
      stopReason?: string;
      provider?: string;
      errorMessage?: string;
    };
    if (msg?.stopReason !== "error" || !ALL_PROVIDER_IDS.has(msg?.provider ?? "")) return;

    const clarified = clarifyMantleError(msg.errorMessage ?? "", msg.provider);
    if (!clarified) return;
    const customType = `${msg.provider}-help`;
    if (
      event.entries.some(
        (e) => (e as { customType?: string }).customType === customType,
      )
    ) {
      return;
    }
    return {
      entries: [
        ...event.entries,
        {
          type: "custom_message",
          customType,
          content: clarified,
          display: true,
        },
      ],
    };
  });

  const api: MantleApis = {
    "openai-completions": openAICompletionsApi(),
    "openai-responses": openAIResponsesApi(),
    "anthropic-messages": anthropicMessagesApi(),
  };

  const agentDir = getAgentDir();
  const grants = createFileGrantStore(join(agentDir, "aws-bedrock-mantle-grants.json"));
  const readFallbackKey = () => readPrimaryStoredKey(join(agentDir, "auth.json"));

  pi.registerProvider(buildMantleProvider(api, resolveGatewayRoot(), grants));
  pi.registerProvider(
    buildMantleProvider(api, resolveUsWest2GatewayRoot(), grants, {
      id: US_WEST_2_PROVIDER_ID,
      name: US_WEST_2_PROVIDER_NAME,
      envVars: US_WEST_2_API_KEY_ENV_VARS,
      readFallbackKey,
    }),
  );
}

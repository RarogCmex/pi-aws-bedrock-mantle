/**
 * Provider-scoped error normalization and actionable diagnostics for AWS Bedrock Mantle.
 */

import { PROVIDER_ID } from "./models.ts";

const CONTEXT_OVERFLOW_RE =
  /context_length_exceeded|maximum context length|prompt is too long|prompt tokens too long|tokens_too_long|exceed(?:s|ed)?[^.\n]{0,80}(?:context|token|length|window)|input tokens? exceed|too many tokens|request size exceeds/i;

const RATE_LIMIT_RE =
  /rate.?limit|too many requests|throttl|\b429\b|\bRPM\b|\bTPM\b|\bTPD\b|\bquota\b/i;

/**
 * Ensure context-overflow errors carry pi-ai's `context_length_exceeded:` marker
 * so auto-compaction fires. Never rewrites rate-limit or quota errors.
 */
export function normalizeOverflowError(errorMessage: string): string | null {
  if (!errorMessage) return null;
  if (errorMessage.startsWith("context_length_exceeded")) return null;
  if (RATE_LIMIT_RE.test(errorMessage)) return null;
  if (!CONTEXT_OVERFLOW_RE.test(errorMessage)) return null;
  return `context_length_exceeded: ${errorMessage}`;
}

const NOT_AVAILABLE_FOR_ACCOUNT_RE =
  /([a-z0-9_.-]+)\s+is not available for this account/i;

const ROUTE_MISMATCH_RE =
  /(?:model\s+[`'"]([^`'"]+)[`'"]\s+isn['’]t supported on this route|does not support the\s+['"]([^'"]+)['"]\s+API)/i;

const AUTH_REJECTED_RE =
  /CallWithBearerToken|Invalid API key|expired.*token|token.*expired|invalid.*bearer|unauthenticated|Authentication failed|\b401\b/i;

/**
 * Rewrite opaque Mantle permission/auth/route errors into actionable guidance.
 */
export function clarifyMantleError(
  errorMessage: string,
  providerId: string = PROVIDER_ID,
): string | undefined {
  if (!errorMessage) return undefined;

  const unavailable = NOT_AVAILABLE_FOR_ACCOUNT_RE.exec(errorMessage);
  if (unavailable) {
    const modelId = unavailable[1];
    return (
      `${providerId}: модель [${modelId}] не активирована для этого AWS-аккаунта на Bedrock Mantle. ` +
      `Проверьте AWS Marketplace / доступ к модели в Bedrock Console или обновите каталог моделей (pi отфильтрует недоступные модели по GET /v1/models/{id}).`
    );
  }

  const routeMatch = ROUTE_MISMATCH_RE.exec(errorMessage);
  if (routeMatch) {
    const target = routeMatch[1] ?? routeMatch[2];
    return (
      `${providerId}: несовпадение endpoint/API для [${target}] (${errorMessage.trim()}). ` +
      `На Mantle часть моделей работает только через /openai/v1 (Gemma 4, Grok 4.x, GPT-5/6), часть через /v1, а Claude — через /anthropic/v1/messages. ` +
      `Убедитесь, что provider-level baseUrl в models.json не перезаписывает per-model маршруты плагина.`
    );
  }

  if (AUTH_REJECTED_RE.test(errorMessage)) {
    return (
      `${providerId}: ключ/токен отклонён (${errorMessage.trim()}). ` +
      `Проверьте AWS_BEARER_TOKEN_BEDROCK, BEDROCK_MANTLE_API_KEY или выполните /login ${providerId}, а также право IAM bedrock-mantle:CallWithBearerToken.`
    );
  }

  return undefined;
}

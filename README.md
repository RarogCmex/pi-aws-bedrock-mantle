# pi-aws-bedrock-mantle

AWS Bedrock Mantle (`https://bedrock-mantle.{region}.api.aws`) provider plugin for [`pi`](https://github.com/earendil-works/pi-coding-agent).

Stock `pi`'s built-in `amazon-bedrock` provider targets `bedrock-runtime` (SigV4 / AWS SDK). This plugin targets the separate **`bedrock-mantle`** endpoint using long-term or short-term Amazon Bedrock API keys (`ABSK...` Bearer tokens).

## Why a dedicated plugin

On `bedrock-mantle`, models are split across three URL prefixes and APIs:

| Surface | URL Prefix | `pi` API | Models |
|---|---|---|---|
| `/v1` Chat | `https://bedrock-mantle.{region}.api.aws/v1` | `openai-completions` | DeepSeek V3.1/V3.2, Qwen3, Z.AI GLM, MiniMax, Mistral, Moonshot Kimi, NVIDIA Nemotron, Gemma 3, Writer Palmyra |
| `/v1` Responses | `https://bedrock-mantle.{region}.api.aws/v1` | `openai-responses` | OpenAI GPT-OSS (`gpt-oss-20b`, `gpt-oss-120b`, `safeguard-*`) |
| `/openai/v1` Responses | `https://bedrock-mantle.{region}.api.aws/openai/v1` | `openai-responses` | Google Gemma 4 (`e2b`, `26b-a4b`, `31b`), xAI Grok (`4.3`, `4.6`), OpenAI GPT-5.x / GPT-6.x |
| `/anthropic` Messages | `https://bedrock-mantle.{region}.api.aws/anthropic` | `anthropic-messages` | Anthropic Claude (4.5, 4.7, 4.8, 5.x, Fable, Mythos) |

Using a single provider-level `baseUrl` in `models.json` breaks models that require `/openai/v1` or `/anthropic`. This plugin sets the verified surface, compat flags, thinking level maps, and AWS In-Region pricing per model, and probes `GET /v1/models` + `GET /v1/models/{id}` so account-gated models (`status: "unavailable"`) are filtered out automatically.

## Setup

### 1. Install / load in `pi`

```bash
pi install git:github.com/RarogCmex/pi-aws-bedrock-mantle@main
```

Or add the path to `packages` in `~/.pi/agent/settings.json`.

### 2. Configure your Bedrock API key & region

Registered providers:

- **`aws-bedrock-mantle`** — configurable gateway (default region `us-east-1`, or `BEDROCK_MANTLE_REGION` / `AWS_REGION` / `AWS_DEFAULT_REGION`, or `BEDROCK_MANTLE_BASE_URL`).
- **`aws-bedrock-mantle-us-west-2`** — dedicated Oregon (`us-west-2`, `https://bedrock-mantle.us-west-2.api.aws`) entry point, where **`xai.grok-4.6`** is available in the Americas (`BEDROCK_MANTLE_US_WEST_2_BASE_URL` for mirror overrides).

Both are deliberately separate from any manual `"bedrock-mantle"` entry in `~/.pi/agent/models.json`, so existing manual config won't clobber per-model `/openai/v1` and `/anthropic` routes.

Authenticate with either:

- `/login aws-bedrock-mantle` inside `pi` (`aws-bedrock-mantle-us-west-2` automatically reuses the saved `aws-bedrock-mantle` key unless you run `/login aws-bedrock-mantle-us-west-2` or set `BEDROCK_MANTLE_US_WEST_2_API_KEY`), **or**
- environment variables:
  - `AWS_BEARER_TOKEN_BEDROCK` (official AWS Bedrock API key env var) or `BEDROCK_MANTLE_API_KEY` (and optional `BEDROCK_MANTLE_US_WEST_2_API_KEY`)
  - `BEDROCK_MANTLE_REGION` / `AWS_REGION` / `AWS_DEFAULT_REGION` (default: `us-east-1`)
  - Optional mirror overrides: `BEDROCK_MANTLE_BASE_URL`, `BEDROCK_MANTLE_US_WEST_2_BASE_URL`

## Development & Tests

```bash
node scripts/link-pi.mjs
npm run check               # tsc typecheck + offline node:test suite (network blocked)
node live/check.ts --no-smoke
```

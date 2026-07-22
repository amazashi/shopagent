# Provider Adapter (TASK-008 / A2)

Worker-side AI provider abstraction: **submit → poll → result**.

When `STORAGE_PROVIDER=oss` and OSS credentials are configured, successful outputs are
downloaded from the provider URL and persisted to OSS as `media_assets` (`source_type=ai_generated`).

## Interface

| Method | Purpose |
|--------|---------|
| `submit(input)` | Start provider job; returns `providerTaskId` |
| `poll(providerTaskId)` | Check status; returns `pending` / `running` / `succeeded` / `failed` |
| `cancel?(id)` | Optional cancel hook |

## Implementations

| Provider | File | Status |
|----------|------|--------|
| `mock` | `mock-image.provider.ts` | Dev fallback — ~400ms delay |
| `openai` | `openai-image.provider.ts` | **Real** — OpenAI-compatible `/v1/images/generations` |
| `dashscope-video` | `dashscope-video.provider.ts` | **Real** — Wan / HappyHorse async video |
| `volc-seedance` | `volc-seedance.provider.ts` | **Real** — Ark Seedance async video |
| `apilio-veo` | `apilio-veo.provider.ts` | **Real** — Apilio Veo async video |

## Env (Worker loads `apps/api/.env`)

```env
PROVIDER_DEFAULT=auto     # auto | mock | openai

# Image channels:
APILIO_API_KEY=...
OPENAI_HK_API_KEY=...
APILIO_BASE_URL=https://api.apilio.ai/v1
APILIO_IMAGE_MODEL=gpt-image-2

# Video (DashScope Wan / HappyHorse):
DASHSCOPE_API_KEY=...
DASHSCOPE_API_BASE=https://dashscope.aliyuncs.com
DASHSCOPE_DISABLE_INSPECTION=true

# Video (Volc Seedance):
VOLCENGINE_API_KEY=...
# VOLCENGINE_BASE_URL=https://ark.cn-beijing.volces.com/api/v3
# VOLC_SEEDANCE_FAST_MODEL=doubao-seedance-2-0-fast-260128
# VOLC_SEEDANCE_MODEL=doubao-seedance-2-0-260128

# Video (Apilio Veo — same APILIO_API_KEY as image channel is fine):
# APILIO_BASE_URL=https://api.apilio.ai/v1
# APILIO_VIDEO_BASE_URL=https://api.apilio.ai   # optional override

VIDEO_API_POLL_INTERVAL_MS=8000
VIDEO_POLL_MAX_ATTEMPTS=180
VIDEO_API_TIMEOUT_MS=900000

# Only set a name after that Provider officially confirms idempotency support.
# Stable request keys and body fingerprints are audited even when these stay unset.
# PROVIDER_IDEMPOTENCY_HEADER_DASHSCOPE=
# PROVIDER_IDEMPOTENCY_HEADER_VOLC=
# PROVIDER_IDEMPOTENCY_HEADER_APILIO=

# Local + Redis global Provider concurrency:
PROVIDER_CONCURRENCY_IMAGE=2
PROVIDER_CONCURRENCY_VIDEO=1
PROVIDER_CONCURRENCY_QUEUE_TIMEOUT_MS=900000
PROVIDER_DISTRIBUTED_CONCURRENCY_ENABLED=true
PROVIDER_DISTRIBUTED_CONCURRENCY_FAIL_OPEN=true
PROVIDER_DISTRIBUTED_CONCURRENCY_LEASE_TTL_MS=120000
# PROVIDER_GLOBAL_CONCURRENCY_VIDEO=1
# PROVIDER_GLOBAL_CONCURRENCY_WAN2_7_T2V=1
```

Async video submit retries reuse one deterministic ShopAgent request key. The key is derived
from task/step identity, Provider/model, canonical request-body SHA-256 and an optional stable
clip suffix. The three header settings above are deliberately empty by default: they control
the header *name*, and no unverified Provider-specific header is invented.

Provider concurrency uses two layers: an in-process semaphore and a Redis ZSET lease shared by
all Worker processes. Active leases renew automatically; a crashed Worker stops renewing and its
slot becomes available after TTL. Redis is addressed through `REDIS_HOST` / `REDIS_PORT`; Docker
is only one development option and is not a runtime requirement.

| Mode | Behavior |
|------|----------|
| `auto` (default) | gpt-image → openai; wan/happyhorse → dashscope; seedance → volc; veo → apilio; else mock |
| `mock` | Always mock (smoke tests) |
| `openai` | Force image API; fail if no credentials |

## Supported features (real API)

| featureCode | Status |
|-------------|--------|
| `text_to_image` | ✅ via `images/generations` (gpt-image) |
| `text_to_video` | ✅ Wan / HappyHorse / Seedance / Veo when keys set |
| `image_to_video` / `reference_video` | 🟡 if input has http image URLs + supporting model |
| `image_edit` | ❌ free-mode not fully wired |

## Mock failure simulation

Pass `__mockFail: true` in task input (mock / video provider).

## Flow

```
TaskProcessor → ProviderRunner → Registry.resolveForModel(model)
  → submit → poll loop → buildTaskOutput (+ OSS ingest)
  → consumeFrozenPoints (success) / releaseFrozenPoints (failure)
```

## Smoke

```bash
node scripts/provider-image-smoke.mjs
node scripts/provider-video-smoke.mjs
# VIDEO_SMOKE_PROVIDER=volc VIDEO_SMOKE_MODEL=doubao-seedance-2-0-fast-260128 node scripts/provider-video-smoke.mjs
# VIDEO_SMOKE_PROVIDER=apilio VIDEO_SMOKE_MODEL=veo3.1-fast node scripts/provider-video-smoke.mjs
# VIDEO_SMOKE_POLL=false node scripts/provider-video-smoke.mjs
```

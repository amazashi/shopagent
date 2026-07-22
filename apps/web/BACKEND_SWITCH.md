# Backend switch guide

How to move from MSW mock to a real API **without frontend code changes**.  
Only environment variables and backend contract alignment are required.

See also: `docs/04-contracts/openapi.yaml`, `ARCHITECTURE_REFACTOR.md`.

---

## 1. Environment variables

### Development (mock — default)

`.env.development`:

```env
VITE_API_BASE_URL=/v1
VITE_ENABLE_MOCK=true
VITE_DEV_API_PROXY=http://localhost:5321
```

### Development (real backend on localhost)

```env
VITE_API_BASE_URL=/v1
VITE_ENABLE_MOCK=false
VITE_DEV_API_PROXY=http://localhost:5321
```

Vite proxies `/v1/*` → `VITE_DEV_API_PROXY`. Start backend on port 5321 (or change proxy target).

### Production / staging

Copy `.env.production.example`:

```env
VITE_API_BASE_URL=https://api.your-domain.com/v1
VITE_ENABLE_MOCK=false
VITE_APP_VERSION=1.0.0
```

**Never** set `VITE_ENABLE_MOCK=true` in production builds. Bootstrap logs an error if detected.

---

## 2. Request flow

```text
Page / Hook
  → src/api/*          (typed API modules)
  → shared/http/client (Axios, headers, token refresh)
  → /v1/*              (relative baseURL)

Development + mock=true   → MSW worker intercepts
Development + mock=false  → Vite proxy → backend
Production                → absolute VITE_API_BASE_URL
```

---

## 3. Frontend API inventory

All paths are relative to `VITE_API_BASE_URL` (default `/v1`).

| Module | Method | Path | Auth | Notes |
|--------|--------|------|------|-------|
| `authApi` | POST | `/auth/login` | — | |
| | POST | `/auth/register` | — | `invitationCode` required |
| | POST | `/auth/refresh` | — | body: `{ refreshToken }` |
| | POST | `/auth/logout` | Bearer | |
| | GET | `/auth/me` | Bearer | **Not in OpenAPI MVP** |
| `creditsApi` | GET | `/points/account` | Bearer | |
| | GET | `/points/transactions` | Bearer | `page`, `pageSize` |
| `taskApi` | POST | `/tasks/quote` | Bearer | returns `quoteId`, credits breakdown |
| | POST | `/tasks` | Bearer | `featureCode`, `modelCode`, `quoteId`, `input` |
| | GET | `/tasks/:id` | Bearer | polling target |
| | GET | `/tasks` | Bearer | history / queue list |
| | POST | `/tasks/:id/cancel` | Bearer | |
| | POST | `/tasks/:id/retry` | Bearer | |
| `modelsApi` | GET | `/models` | — | query: `featureCode` |
| `assetsApi` | GET | `/assets` | Bearer | query: `kind`, `purpose`, `scope` |
| | POST | `/assets/upload-url` | Bearer | pre-signed PUT URL |
| | POST | `/assets/complete` | Bearer | body: `{ assetId, etag? }` |
| `paymentApi` | POST | `/payments/orders` | Bearer | |
| | GET | `/payments/orders/:id` | Bearer | poll until terminal |
| | POST | `/payments/orders/:id/mock-pay` | Bearer | **Mock only** — omit in prod |
| `contentApi` | GET | `/content/explore` | — | public feed |
| | GET | `/content/gallery` | Bearer | query: `category` |
| | POST | `/content/gallery` | Bearer | `{ assetId, category }` |
| | DELETE | `/content/gallery/:id` | Bearer | |

Mock-only (do not implement in prod): `POST /dev/reset`.

---

## 4. OpenAPI MVP vs frontend extensions

| In OpenAPI MVP | Frontend also expects |
|----------------|----------------------|
| `POST /tasks/image` | Generic `POST /tasks` + `POST /tasks/quote` with `featureCode` |
| `GET /tasks/{taskId}` | Same path; status machine below |
| `GET /tasks/{taskId}/events` | Optional SSE — frontend currently **polls** `GET /tasks/:id` |
| — | `GET /auth/me` |
| — | `GET /models?featureCode=` |
| — | `GET /assets`, `POST /assets/complete` |
| — | Payment endpoints |
| — | Content (explore / gallery) endpoints |

Backend can either extend OpenAPI to match the table above, or provide an adapter layer.

---

## 5. Response envelope (required)

Every JSON response:

```json
{
  "code": "OK",
  "message": "success",
  "data": { },
  "requestId": "req_xxx"
}
```

Failure:

```json
{
  "code": "INSUFFICIENT_CREDITS",
  "message": "…",
  "data": null,
  "requestId": "req_xxx",
  "retryAfter": 30
}
```

Frontend maps codes in `src/types/api.ts` and `src/shared/errors/business-errors.ts`.

---

## 6. Headers (sent on every request)

| Header | Purpose |
|--------|---------|
| `Authorization: Bearer <accessToken>` | Protected routes |
| `Accept-Language` | `zh` / `en` from i18n |
| `X-Request-Id` | Client-generated trace id |
| `X-Client-Version` | `VITE_APP_VERSION` |
| `X-Idempotency-Key` | POST/PUT/PATCH/DELETE writes |

---

## 7. Auth & token refresh

1. Login/register → `{ user, tokens: { accessToken, refreshToken?, expiresIn? } }`
2. Access token stored in sessionStorage (or localStorage if “remember me”).
3. On `code: AUTH_EXPIRED`, client calls `POST /auth/refresh` with refresh token (single-flight).
4. Refresh failure → redirect to `/login?redirect=…`

Confirm with backend: refresh token in **body** (current frontend) vs HttpOnly cookie (`withCredentials: true` is already enabled).

---

## 8. Task state machine

Frontend polling treats these as terminal: `succeeded`, `failed`, `cancelled`.

Expected lifecycle:

```text
created → queued → running → succeeded | failed | cancelled
```

`GenerationTask` shape: see `src/types/domain.ts`.

---

## 9. Quote → create binding

1. `POST /tasks/quote` with feature params → `{ quoteId, credits, breakdown, expiresAt }`
2. `POST /tasks` must include the same `quoteId`; reject expired or mismatched quotes.

Frontend never computes final credits — only displays quote from API.

---

## 10. Upload (pre-signed)

1. `POST /assets/upload-url` → `{ assetId, uploadUrl, headers?, expiresAt }`
2. Client `PUT` file to `uploadUrl` (real URL, not `mock://`)
3. `POST /assets/complete` → `{ id, status, previewUrl?, … }`

`purpose` values: `product`, `avatar`, `reference`, `audio`, `video`.

---

## 11. Payment

1. `POST /payments/orders` → order in `created` / `pending`
2. User completes payment on provider page or embedded flow
3. Frontend polls `GET /payments/orders/:id` until `paid` | `failed` | `cancelled`
4. **Credits must be credited server-side** (webhook), not on client callback alone

Remove or 404 `mock-pay` in production.

---

## 12. Switch checklist

### Before first real-backend test

- [ ] Backend serves `{ code, message, data, requestId }` on all routes
- [ ] Error codes match `BusinessErrorCode` in `src/types/api.ts`
- [ ] CORS allows frontend origin (if API on different domain)
- [ ] Cookie policy agreed if using HttpOnly refresh tokens

### Per-domain smoke tests (mock off)

- [ ] `POST /auth/login` → `GET /auth/me` + `GET /points/account`
- [ ] `GET /models?featureCode=text_to_image`
- [ ] Upload: upload-url → PUT → complete
- [ ] `POST /tasks/quote` → `POST /tasks` → poll `GET /tasks/:id` → credits decrease
- [ ] `GET /tasks` returns history items
- [ ] Payment order create + poll (if enabled)
- [ ] `GET /content/explore`, gallery CRUD (if enabled)

### Production release

- [ ] `VITE_ENABLE_MOCK=false` in CI/build
- [ ] `VITE_API_BASE_URL` points to production API
- [ ] No `mock-pay` or `/dev/reset` exposed
- [ ] Verify build log has no `[ShopAgent] Production build must not enable MSW` error

---

## 13. Local verification

```bash
cd apps/web

# Mock mode (default)
npm run dev

# Real backend on :5321
# Edit .env.development: VITE_ENABLE_MOCK=false
npm run dev
```

Console (mock off): `[ShopAgent] Mock disabled. API requests go to Vite proxy → http://localhost:5321`

```bash
npm run build   # must pass with VITE_ENABLE_MOCK=false
```

---

## 14. Future: replace polling with SSE

OpenAPI defines `GET /tasks/{taskId}/events`. To adopt:

1. Add `taskApi.subscribeEvents(taskId)` in `src/api/task.ts`
2. Update `useTaskPolling` to prefer SSE, fall back to poll
3. No page/UI changes required if hook API stays the same

---

*Last updated: 2026-07-11 (Phase 8 — backend switch infra)*

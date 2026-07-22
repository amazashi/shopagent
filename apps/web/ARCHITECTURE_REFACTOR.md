# Frontend architecture refactor — phase 1 (P0 foundation)

Completed on 2026-07-11.

## Backup

- Full copy: `backup/apps-web/` (excludes `node_modules`, `dist`)
- Restore instructions: `backup/README.md`

## Phase 1 — Unified API foundation

### Added

| Path | Purpose |
|------|---------|
| `src/shared/http/client.ts` | Axios client, headers, idempotency, token refresh single-flight |
| `src/shared/auth/*` | Token store (sessionStorage), auth session helpers |
| `src/shared/errors/*` | ApiError, business error message map |
| `src/api/*` | API modules: auth, task, credits, assets, models |
| `src/types/*` | ApiResponse, GenerationTask, Quote, ModelCapability |
| `src/config/*` | env + app config |
| `src/components/ErrorBoundary.tsx` | Global error boundary |
| `.env.example` | Environment variable template |

### Updated

- `vite.config.ts` — `@` alias, `/v1` dev proxy
- `tsconfig.app.json` — path alias `@/*`
- `App.tsx` — ErrorBoundary + auth refresh hook placeholder
- `i18n/context.tsx` — sync `Accept-Language` header

### Unchanged (UI preserved)

- All existing pages, routes, components and styles remain as-is
- No page migrated to new API modules yet

## Phase 2 — MSW Mock layer ✅

See `src/mocks/README.md` for test accounts and API list.

| Path | Purpose |
|------|---------|
| `src/mocks/handlers/*` | auth, tasks, credits, assets, models, payments |
| `src/mocks/data/store.ts` | In-memory mock state |
| `src/mocks/scenarios.ts` | Dev scenario switcher |
| `src/api/payment.ts` | Payment API module |
| `.env.development` | `VITE_ENABLE_MOCK=true` |

Updated: `main.tsx` (MSW bootstrap), `config/env.ts` (`VITE_ENABLE_MOCK`)

## Phase 3 — AuthProvider + route guards ✅

| Path | Purpose |
|------|---------|
| `src/features/auth/AuthProvider.tsx` | Auth context: login, register, logout, bootstrap `me()` + credits |
| `src/routes/guards.tsx` | `ProtectedRoute`, `GuestRoute` |
| `src/pages/auth/AuthPages.tsx` | Wired to `authApi` with error display |
| `src/shared/auth/token-store.ts` | Access + refresh tokens, remember-me storage |

### Route policy

- **Public**: `/`, `/explore`, `/login`, `/register`
- **Protected**: workspace creation routes, `/gallery`, `/history`, `/my`, etc.
- Unauthenticated users redirect to `/login?redirect=...`

### Mock test account

- Email: `demo@shopagent.test`
- Password: `123456`
- Invitation code: `SHOP-2026`

Updated: `App.tsx`, `routes.tsx`, `HomeNavbar.tsx` (credits badge), `shared/http/client.ts`

## Phase 4 — Upload service + task hooks + first Generate loop ✅

| Path | Purpose |
|------|---------|
| `src/shared/upload/upload-service.ts` | upload-url → mock/real PUT → complete |
| `src/hooks/useFileUpload.ts` | File upload hook with progress |
| `src/hooks/useQuote.ts` | Debounced quote via `taskApi.quote` |
| `src/hooks/useTaskPolling.ts` | Task polling with backoff |
| `src/hooks/useGenerate.ts` | Quote + create + poll orchestration |
| `src/hooks/useTaskQueue.ts` | Historical queue from `taskApi.list` |

### Wired pages

- `/free-mode/image/text-image` — full quote → generate → poll → credits refresh
- `HistoricalQueue` — live tasks from API (replaces `historyQueueData.ts` in sidebar)
- `UploadField` — optional `purpose` + `onAssetsChange` for real uploads
- `AudioUploadField` — uploads via `uploadService`, stores `assetId`

## Phase 5 — Billing, models, mock console ✅

| Path | Purpose |
|------|---------|
| `src/features/billing/*` | Credits overview, payment top-up, quote breakdown |
| `src/hooks/useModels.ts` | Models by feature from `modelsApi` |
| `src/hooks/usePayment.ts` | Create order → mock pay → poll status |
| `src/components/dev/MockDevConsole.tsx` | Scenario switcher (dev + mock only) |
| `src/mocks/handlers/dev.ts` | `POST /v1/dev/reset` |

### Wired UI

- **Text-to-image** footer shows quote breakdown + API-driven model list
- **`/my`** shows live credits, transactions, and top-up packages
- **Mock console** bottom-right when `VITE_ENABLE_MOCK=true`

Updated: payment MSW handler credits top-up, `ModelSelection`, `GenerateActionBar`

## Phase 6 — Page migration ✅ batch 1–2

All major creation routes now use `useGenerationForm` + `GenerationFooter`.

| Route | featureCode |
|-------|-------------|
| Free mode text-image / text-video | `text_to_image`, `text_to_video` |
| Ecommerce listing / try-on | `image_set` |
| Viral copy / create / translate | `viral_copy`, `viral_create`, `translate` |
| Digital human | `text_to_video` |
| History / queue | `taskApi.list` |
| Avatar / voice library | `GET /v1/assets` |

Removed: `src/data/historyQueueData.ts`

## Phase 7 — P2 content + free-mode completion ✅

| Path | Purpose |
|------|---------|
| `src/api/content.ts` | Explore feed + gallery CRUD |
| `src/hooks/useExploreFeed.ts` | Explore masonry data |
| `src/hooks/useGalleryLibrary.ts` | Gallery list/filter/upload/delete |
| `src/mocks/handlers/content.ts` | `GET /content/explore`, gallery endpoints |

### Wired pages

| Route | featureCode |
|-------|-------------|
| Free mode image-video | `image_to_video` |
| Free mode reference video | `reference_video` |
| Free mode video edit | `video_edit` |
| Free mode image edit | `image_edit` |
| Free mode image fusion | `reference_image` |
| `/explore` | `contentApi.listExplore` |
| `/gallery` | upload + `contentApi.listGallery` |

All free-mode creation routes now use `useGenerationForm` + `GenerationFooter` + real uploads.

## Phase 8 — Backend switch infra ✅ (no UI changes)

| Path | Purpose |
|------|---------|
| `BACKEND_SWITCH.md` | Env matrix, API inventory, OpenAPI gap notes, smoke checklist |
| `.env.development` | Default mock-on local config |
| `.env.production.example` | Production template |
| `src/config/validate-env.ts` | Bootstrap env guard (console only) |
| `src/api/index.ts` | Barrel export for all API modules |
| `vite.config.ts` | `VITE_DEV_API_PROXY` for real-backend dev |

Mock dev console already hidden when `VITE_ENABLE_MOCK=false` or non-dev build.

## Phase 9 — Mock API completion ✅ (no UI changes)

| Item | Detail |
|------|--------|
| Auth | forgot/reset-password; session `currentUserId` |
| Assets | GET/DELETE by id |
| Models | GET `/:modelId/capability` |
| Payments | orders in `mockStore`; idempotency; cancel |
| Works | GET `/works`, `/works/:id` + `src/api/works.ts` |
| Tasks | quote expiry; `TASK_NOT_FOUND`; auto-create works on success |
| Seed | welcome ledger, demo task/work |
| Run | root `README.md` + `package.json`; `postinstall` msw init |

### Remaining (optional)

- `GenerationPage.tsx` legacy placeholder thumbs (若仍有路由使用）

## Phase 10 — Static UI → Mock ✅ (no CSS changes)

| Page / Component | API |
|------------------|-----|
| `EcommerceHubView` | `GET /content/hub?category=` |
| `MyPage` recent works | `worksApi.list` |
| `SubtitleStylePage` | `GET /content/subtitle-style` |
| Voice presets | `GET /content/voice-presets` |

## Verify locally

```bash
cd apps/web
npm run build
npm run dev
```

Build should pass; existing UI routes should render unchanged.

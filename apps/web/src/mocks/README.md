# MSW Mock API（开发环境）

本地开发默认 `VITE_ENABLE_MOCK=true`，所有 `/v1/*` 请求由 MSW 拦截。  
**无需启动任何后端服务**即可完整演示业务流程。

关闭 Mock、对接真实后端：见 [BACKEND_SWITCH.md](../BACKEND_SWITCH.md)。

## 测试账号

密码均为 `123456`，邀请码 `SHOP-2026`。

| 邮箱 | 分享计划 | My 页分销区 | 说明 |
|------|:--------:|:-------------:|------|
| `demo@shopagent.test` | ✅ 已开通 | 显示 Get Share Code / Commission / Withdraw | 佣金 6850 HKD，分享码 `SHOP-287645173` |
| `basic@shopagent.test` | ❌ 未开通 | **不显示**分销区域 | 模拟管理员未开启分享的普通用户 |

> 分享是否显示由 `AuthUser.shareProgramEnabled` + `GET /affiliate/summary` 的 `enabled` 共同决定；新注册用户默认 `shareProgramEnabled: false`。

初始积分：300（含欢迎流水 `ptx_welcome`）。  
种子数据含 1 条已完成 demo 任务 / 作品，便于历史页预览。

## 已 Mock 接口

```text
# Auth
POST /v1/auth/login|register|refresh|logout|forgot-password|reset-password
GET  /v1/auth/me

# Points
GET  /v1/points/account
GET  /v1/points/transactions

# Models
GET  /v1/models?featureCode=
GET  /v1/models/:modelId/capability

# Tasks
POST /v1/tasks/quote
POST /v1/tasks
GET  /v1/tasks/:id
GET  /v1/tasks
POST /v1/tasks/:id/cancel|retry

# Assets
GET    /v1/assets?kind=&purpose=&scope=
GET    /v1/assets/:assetId
DELETE /v1/assets/:assetId
POST   /v1/assets/upload-url
POST   /v1/assets/complete

# Payments
POST /v1/payments/orders
GET  /v1/payments/orders/:id
POST /v1/payments/orders/:id/mock-pay
POST /v1/payments/orders/:id/cancel

# Content
GET    /v1/content/explore
GET    /v1/content/gallery
POST   /v1/content/gallery
DELETE /v1/content/gallery/:id
GET    /v1/content/hub?category=video|image
GET    /v1/content/voice-presets
GET    /v1/content/subtitle-style

# Works
GET /v1/works
GET /v1/works/:workId

# Dev (mock-only)
POST /v1/dev/reset
```

## 任务状态模拟

创建任务后，轮询 `GET /tasks/:id` 会推进：

```text
queued → running → succeeded
```

失败场景（Mock 面板或 localStorage）：

```text
queued → running → failed
```

## Mock 场景

```js
localStorage.setItem('shopagent_mock_scenario', 'task_failure')
```

可选值见 `src/mocks/scenarios.ts`：

`normal` · `token_expired` · `forbidden` · `rate_limited` · `insufficient_credits` · `task_failure` · `task_timeout` · `payment_pending` · `payment_failed` · `model_unavailable` · `server_error`

## 关闭 Mock

```env
VITE_ENABLE_MOCK=false
VITE_DEV_API_PROXY=http://localhost:5321
```

## 浏览器验证

1. `npm run dev`
2. Console 应看到 `[MSW] Mock API enabled at /v1/*`
3. 执行：

```js
fetch('/v1/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'demo@shopagent.test', password: '123456' })
}).then(r => r.json()).then(console.log)
```

应返回 `code: "OK"` 和 token。

## 重置 Mock 数据

Dev 面板 **Reset**，或：

```js
fetch('/v1/dev/reset', { method: 'POST' }).then(r => r.json()).then(console.log)
```

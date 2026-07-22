# ShopAgent Web 前端

React 19 + Vite 8 + TypeScript。**默认 Mock 模式，无需后端即可运行全部业务流程。**

## 启动（独立运行）

```bash
npm install
npm run dev
```

打开 http://localhost:5323

首次安装会自动执行 `msw init public`（`postinstall`），确保 Service Worker 就绪。

## Mock 测试账号

| 字段 | 值 |
|------|-----|
| 邮箱 | `demo@shopagent.test` |
| 密码 | `123456` |
| 邀请码 | `SHOP-2026` |

Console 应看到：`[MSW] Mock API enabled at /v1/*`

右下角 **Mock** 面板（仅开发 + Mock 开启）可切换异常场景。

## 环境变量

| 文件 | 用途 |
|------|------|
| `.env.development` | 本地开发，Mock 默认开启 |
| `.env.example` | 变量说明模板 |
| `.env.production.example` | 生产环境模板 |

```env
VITE_API_BASE_URL=/v1
VITE_ENABLE_MOCK=true
VITE_APP_VERSION=0.0.0-dev
```

## 架构

```text
Page / Hook
  → src/api/*           业务 API 模块
  → shared/http/client  统一 HTTP（鉴权、错误、幂等）
  → MSW /v1/*           Mock（开发）或真实 API（生产）
```

**禁止**：页面内直接 `fetch`、硬编码任务/积分数据、`setTimeout` 模拟任务成功。

详见 `ARCHITECTURE_REFACTOR.md`、`BACKEND_SWITCH.md`、`src/mocks/README.md`。

## Mock 接口覆盖

- Auth：login / register / refresh / logout / me / forgot-password / reset-password
- Points：account / transactions（充值、冻结、扣费、退款流水）
- Models：list / capability
- Tasks：quote / create / get / list / cancel / retry（异步状态推进 + 积分冻结）
- Assets：list / get / delete / upload-url / complete
- Payments：orders / mock-pay / cancel（幂等 + 状态机）
- Content：explore / gallery
- Works：list / detail
- Dev：`POST /dev/reset`（Mock 重置）

## 构建

```bash
npm run build
npm run preview
```

## 技术栈

- React 19 + TypeScript + Vite 8
- React Router 7
- Axios + MSW 2
- Lucide Icons

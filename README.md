# ShopAgent

AI 电商视频 SaaS 前端。**无需后端**即可本地完整运行（MSW Mock API）。

推荐运行时：**Node 22 LTS + npm 10**。执行 `npm run runtime:check` 检查版本；当前系统
没有 Node 版本管理器时，可用 `npm run dev:worker:node22` 启动 Node 22 Worker。

## 快速启动

```bash
# 方式一：项目根目录
npm run install:web   # 首次
npm run dev

# 方式二：进入前端目录
cd apps/web
npm install
npm run dev
```

浏览器打开：**http://localhost:5323**

## Mock 测试账号

| 字段 | 值 |
|------|-----|
| 邮箱 | `demo@shopagent.test` |
| 密码 | `123456` |
| 邀请码 | `SHOP-2026` |

## 架构

```text
页面 → src/api/* → shared/http → MSW (/v1/*)
```

- 开发默认 `VITE_ENABLE_MOCK=true`（见 `apps/web/.env.development`）
- 关闭 Mock、对接真实后端：见 `apps/web/BACKEND_SWITCH.md`

## 文档

| 文档 | 说明 |
|------|------|
| `apps/web/ARCHITECTURE_REFACTOR.md` | 前端架构改造进度 |
| `apps/web/BACKEND_SWITCH.md` | 后端接入切换清单 |
| `apps/web/src/mocks/README.md` | Mock 接口列表 |
| `docs/2026-07-11/无后端文档.md` | Mock 改造任务书 |
| `docs/2026-07-11/前台架构文档.md` | 前台架构规范 |
| `docs/04-contracts/openapi.yaml` | API 契约草案 |

## 后端 API（TASK-001）

Monorepo：`apps/api`（NestJS）、`packages/database`（TASK-002 占位）、`infra/`（Docker）。

```bash
npm install              # 根目录，安装 api workspace 依赖
npm run infra:up         # MySQL 5.7 + Redis + Kafka（需 Docker Desktop）
npm run dev:api          # http://localhost:5321
npm run auth:smoke       # 用户认证（TASK-004）
npm run assets:smoke     # 资产管理（TASK-005，local 存储）
npm run models:smoke     # 模型中心（TASK-006）
npm run tasks:smoke      # 任务全链路（TASK-007～010）
npm run credits:smoke    # 积分冻结/幂等（TASK-009）
npm run works:smoke      # 作品列表（TASK-011）
npm run affiliate:smoke  # 分销摘要（TASK-011）
npm run provider:smoke     # 真实出图 API 直连测试（A2，需 API Key）
npm run dev:worker       # 启动 Kafka worker
npm run admin:smoke      # 管理员认证（TASK-003）
npm run admin:ops-smoke  # 运营后台 API（用户/积分/任务等）
npm run dev:admin        # 运营后台 UI http://localhost:5326
npm run infra:smoke      # /health + /health/ready
npm run api:smoke        # 本机 API + 外部依赖 + Demo 登录（不走系统代理）
npm run web:api-smoke    # 运行中的 Web 经 Vite 代理联调真实 API
npm run e2e:core         # 核心工作流预检；设置 CORE_E2E_EXECUTE=true 才创建计费任务
npm run resume:smoke     # 多步任务失败检查点恢复规则
npm run resume:integration # Mock Provider 下验证失败→退款→续跑→结算
```

`npm run dev:api` 默认直接在当前系统启动，不依赖 WSL 或 Docker。API 仍需连接
MySQL / Redis / Kafka，但这些服务可以使用 `apps/api/.env` 配置的远程实例；只有在
本机没有可用实例时，才需要执行 `npm run infra:up` 启动仓库附带的 Docker 开发环境。
如需沿用旧的 WSL 启动方式，可执行 `npm run dev:api:wsl`。

前端对接真实 API（`apps/web/.env.development`）：

```bash
VITE_ENABLE_MOCK=false
VITE_API_BASE_URL=http://localhost:5321/v1
```

测试账号：`demo@shopagent.test` / `123456`

| 端点 | 说明 |
|------|------|
| `GET /health` | 存活探针（不依赖 Docker） |
| `GET /health/ready` | MySQL / Redis / Kafka 就绪（需 `infra:up`） |

详见 `infra/README.md`、`apps/api/.env.example`。

## 目录

```text
ShopAgent/
├── apps/
│   ├── web/           # 用户前台（Vite + React）
│   ├── admin/         # 运营后台（Vite + React，端口 5326）
│   ├── api/           # NestJS REST API
│   └── worker/        # Kafka worker
├── packages/database/ # Prisma
├── infra/             # docker-compose.yml
├── docs/              # 产品 / 流程 / 契约文档
├── test/              # API 探针脚本（可选）
└── backup/            # 历史 UI 备份
```

## 构建

```bash
npm run build          # 前端
npm run build:api      # 后端
npm run preview        # 预览生产构建（Mock 默认关闭，需配置 .env.production）
```

# ShopAgent 本地基础设施（TASK-001）

## 组件

| 服务 | 镜像 | 端口 | 内存限制 |
|------|------|------|----------|
| MySQL 5.7 | `mysql:5.7` | **3307**（宿主机，避开本机 3306） | 512MB |
| Redis 7 | `redis:7-alpine` | 6379 | 256MB |
| Kafka 3.7 KRaft | `bitnami/kafka:3.7.1` | **9094**（宿主机） | 768MB |

首次启动 MySQL 会自动执行 `sql_design/migrations/001_mvp.sql`。

## 前置条件

- **WSL2 + Docker**（本机已配置）：默认使用 `Ubuntu-24.04` 内的 Docker Engine
- 或 [Docker Desktop](https://www.docker.com/products/docker-desktop/)（Windows 可直接 `docker compose`）
- 可用内存建议 **≥8GB**（仅基础设施约 **1.2～1.8GB**）
- **3306 端口**：若本机已有 MySQL，请先停掉或改 `infra/.env` 中 `MYSQL_PORT`（并同步 `apps/api/.env`）

### WSL2 Docker（本机方案）

Windows 未装 Docker Desktop 时，根目录 `npm run infra:*` 会通过 WSL2 执行：

```powershell
npm run infra:pull   # 首次：经国内镜像拉取 mysql/redis/kafka
npm run infra:up
npm run infra:ps
```

WSL 内镜像加速已写入 `/etc/docker/daemon.json`（DaoCloud）。Kafka 需华为云镜像，见 `scripts/infra-pull-images.sh`。

## 启动 / 停止

```powershell
# 仓库根目录
npm run infra:up
npm run infra:ps
npm run infra:logs

npm run infra:down
```

或：

```powershell
docker compose -f infra/docker-compose.yml up -d
docker compose -f infra/docker-compose.yml ps
```

## 连接信息（默认）

| 变量 | 值 |
|------|-----|
| `DATABASE_URL` | `mysql://shopagent:shopagent@127.0.0.1:3307/shopagent` |
| `REDIS_URL` | `redis://127.0.0.1:6379` |
| `KAFKA_BROKERS` | `127.0.0.1:9094` |

## API 健康检查

```powershell
npm run dev:api
curl http://localhost:5321/health
curl http://localhost:5321/health/ready
```

- `/health` — 进程存活（不依赖 Docker）
- `/health/ready` — 检测 MySQL / Redis / Kafka（需 `infra:up`）

## 冒烟脚本

```powershell
npm run infra:smoke
```

## 内存占用查看

```powershell
docker stats shopagent-mysql shopagent-redis shopagent-kafka
```

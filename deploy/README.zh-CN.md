# ShopAgent 生产部署

本部署包包含用户前台、管理后台、API、Kafka Worker、Prisma 模型和 SQL 迁移。
MySQL、Redis、Kafka 继续连接 `8.217.166.125`，不要在应用服务器启动 `infra/docker-compose.yml`。

## 1. 服务器依赖

- Linux x86_64
- Node.js 22、npm 10
- Nginx
- FFmpeg
- systemd
- 可访问 `8.217.166.125:13306`、`:26739`、`:9092`

## 2. 解压与权限

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin shopagent || true
sudo mkdir -p /opt/shopagent
sudo unzip ShopAgent-production-*.zip -d /opt/shopagent
sudo chown -R shopagent:shopagent /opt/shopagent
cd /opt/shopagent
```

如果压缩包外层包含版本目录，将该目录内容移动到 `/opt/shopagent`，确保
`/opt/shopagent/apps/api` 存在。

## 3. 配置密钥

```bash
cp deploy/api.env.production.example apps/api/.env
chmod 600 apps/api/.env
```

编辑 `apps/api/.env`，替换所有 `__...__` 占位符和两个正式域名。密码包含特殊字符时，
`DATABASE_URL` 中的密码必须进行 URL 编码。

## 4. 构建与迁移

```bash
chmod +x deploy/*.sh
./deploy/build-production.sh
./deploy/migrate.sh
npm run oss:cors
```

`006_explore_uploads` 已在当前远程数据库应用，迁移脚本具有幂等检查，可以安全重复执行。

## 5. systemd

```bash
sudo cp deploy/systemd/shopagent-*.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now shopagent-api shopagent-worker
sudo systemctl status shopagent-api shopagent-worker
```

## 6. Nginx

编辑 `deploy/nginx/shopagent.conf.example` 中的域名，然后：

```bash
sudo cp deploy/nginx/shopagent.conf.example /etc/nginx/sites-available/shopagent.conf
sudo ln -s /etc/nginx/sites-available/shopagent.conf /etc/nginx/sites-enabled/shopagent.conf
sudo nginx -t
sudo systemctl reload nginx
```

使用 Certbot 或云负载均衡配置 HTTPS 后，再把 `OSS_CORS_ALLOWED_ORIGINS` 改为正式 HTTPS 域名并执行 `npm run oss:cors`。

## 7. 验证

```bash
curl http://127.0.0.1:5321/health
curl http://127.0.0.1:5321/health/ready
journalctl -u shopagent-api -n 100 --no-pager
journalctl -u shopagent-worker -n 100 --no-pager
```

`/health/ready` 的 MySQL、Redis、Kafka 必须全部为 `ok: true`。

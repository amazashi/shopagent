# Storage 模块（TASK-005 / A3 OSS）

上传存储抽象层，支持本地开发与阿里云 OSS。

## Provider

| Provider | `STORAGE_PROVIDER` | 说明 |
|----------|-------------------|------|
| **Local** | `local` | 开发用；返回 `mock://` 上传 URL |
| **OSS** | `oss` | 阿里云预签名 PUT 直传 |

## 环境变量

```env
STORAGE_PROVIDER=oss

# 必填 — 阿里云 RAM AccessKey（非宝塔面板密码）
OSS_ACCESS_KEY_ID=
OSS_ACCESS_KEY_SECRET=

# Bucket 信息
OSS_ENDPOINT=oss-cn-hongkong.aliyuncs.com
OSS_BUCKET=onevice
OSS_REGION=oss-cn-hongkong
OSS_PUBLIC_BASE_URL=https://onevice.oss-cn-hongkong.aliyuncs.com

# 可选
OSS_PUBLIC_READ=false              # true = 预览用公开 URL；false = 签名 GET URL（7 天）
OSS_UPLOAD_URL_EXPIRES_SECONDS=900 # 预签名上传有效期
OSS_SIGNED_URL_TTL_SECONDS=604800  # 私有桶预览签名有效期
```

## 上传流程（前后端不变）

1. `POST /v1/assets/upload-url` → 返回 `uploadUrl`（HTTPS 预签名 PUT）
2. 客户端 `PUT uploadUrl`，Body 为文件，Header 带 `Content-Type`
3. `POST /v1/assets/complete` → HEAD 校验 OSS 对象，写入 `previewUrl`

## 对象路径

```
{purpose}/{userId}/{assetId}/{fileName}
```

示例：`reference/1001/asset_xxx/sample.png`

## 测试

```bash
# 本地 mock 存储
STORAGE_PROVIDER=local npm run assets:smoke

# OSS 真实上传（需 API 运行 + AccessKey 已配置）
npm run oss:smoke
```

## 阿里云控制台配置建议

1. 创建 RAM 用户，授予 `AliyunOSSFullAccess` 或最小权限（PutObject/GetObject/DeleteObject/HeadObject）
2. 创建 AccessKey，填入 `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET`
3. Bucket `onevice` CORS（允许前端直传）：

```xml
<CORSRule>
  <AllowedOrigin>*</AllowedOrigin>
  <AllowedMethod>PUT</AllowedMethod>
  <AllowedMethod>GET</AllowedMethod>
  <AllowedHeader>*</AllowedHeader>
  <ExposeHeader>ETag</ExposeHeader>
  <MaxAgeSeconds>3600</MaxAgeSeconds>
</CORSRule>
```

4. 若前端需直接访问预览图，将 Bucket 设为公共读或配置 CDN，并设 `OSS_PUBLIC_READ=true`

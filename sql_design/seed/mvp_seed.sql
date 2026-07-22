-- ShopAgent MVP Seed Data
-- 执行前请先运行 migrations/001_mvp.sql
-- 密码均为: ShopAgent@123 （bcrypt cost=10）

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------------
-- 用户
-- id 1001: admin@shopagent.local
-- id 1002: demo@shopagent.local（测试用户，无初始积分）
-- password_hash: bcrypt('ShopAgent@123')
-- ---------------------------------------------------------------------------

INSERT INTO users (id, email, password_hash, nickname, locale, status, inviter_user_id, created_at, updated_at)
VALUES
  (1001, 'admin@shopagent.local', '$2b$10$6L1g3ntNBNzByV4W9Em/1OLUJYb4FGPScDqPdZmRgs22gA1BLLBRe', 'Admin', 'zh', 'active', NULL, NOW(), NOW()),
  (1002, 'demo@shopagent.local', '$2b$10$6L1g3ntNBNzByV4W9Em/1OLUJYb4FGPScDqPdZmRgs22gA1BLLBRe', 'Demo User', 'en', 'active', NULL, NOW(), NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

INSERT INTO point_accounts (user_id, available_points, frozen_points, total_recharge_points, total_consumed_points, version, updated_at)
VALUES
  (1001, 999999, 0, 999999, 0, 0, NOW()),
  (1002, 0, 0, 0, 0, 0, NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

-- ---------------------------------------------------------------------------
-- 邀请码（OQ-P02: 支持一次性与多次）
-- ---------------------------------------------------------------------------

INSERT INTO invitation_codes (id, code, code_type, created_by_user_id, max_uses, used_count, status, created_at, updated_at)
VALUES
  (2001, 'MVP-ONCE-2026', 'register', 1001, 1, 0, 'active', NOW(), NOW()),
  (2002, 'MVP-MULTI-2026', 'register', 1001, 100, 0, 'active', NOW(), NOW()),
  (2003, 'INTERNAL-DEV', 'internal', 1001, 9999, 0, 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

-- ---------------------------------------------------------------------------
-- 功能与模型（OQ-B01: 后台可配置模型积分）
-- ---------------------------------------------------------------------------

INSERT INTO ai_features (id, feature_code, name_zh, name_en, category, status, point_multiplier, created_at, updated_at)
VALUES
  (3001, 'text_to_image', '文生图', 'Text to Image', 'free_image', 'active', 1.0000, NOW(), NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

INSERT INTO ai_models (id, model_code, display_name, provider, model_type, model_class, provider_model_code, status, created_at, updated_at)
VALUES
  (4001, 'mock-image-v1', 'Mock 文生图（开发）', 'mock', 'image', 'A', 'mock-image-v1', 'active', NOW(), NOW()),
  (4002, 'wan2.7-image-pro', 'Wan 2.7 Image Pro', 'dashscope', 'image', 'A', 'wan2.7-image-pro', 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

INSERT INTO model_capabilities (id, model_id, capability, supported_ratios, supported_resolutions)
VALUES
  (5001, 4001, 'text_to_image', '["1:1","4:3","16:9"]', '["1024x1024"]'),
  (5002, 4002, 'text_to_image', '["1:1","4:3","3:4","16:9","9:16"]', '["1024x1024","2048x2048"]')
ON DUPLICATE KEY UPDATE capability = VALUES(capability);

INSERT INTO model_pricing_rules (id, model_id, capability, resolution, aspect_ratio, base_points, priority, effective_from, status)
VALUES
  (6001, 4001, 'text_to_image', '1024x1024', '1:1', 10, 100, '2026-01-01 00:00:00', 'active'),
  (6002, 4002, 'text_to_image', '1024x1024', '1:1', 20, 100, '2026-01-01 00:00:00', 'active'),
  (6003, 4002, 'text_to_image', '2048x2048', '1:1', 40, 100, '2026-01-01 00:00:00', 'active')
ON DUPLICATE KEY UPDATE base_points = VALUES(base_points);

-- MVP 默认使用 mock-image-v1（10 积分）；切换模型时按 pricing_rules 查价

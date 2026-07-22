-- ShopAgent Full Seed (002)
-- Requires: 001_mvp.sql + 002_full.sql
-- Demo password: 123456

SET NAMES utf8mb4;

-- bcrypt('123456', cost=10)
SET @pwd := '$2b$10$.e4ARY9XEYOqRv9YhuEx0Oq.x/z9zq26teTysBbEJjVwjcdTJ3nA.';

-- ---------------------------------------------------------------------------
-- Admin (super_admin)
-- ---------------------------------------------------------------------------

INSERT INTO admin_users (id, email, password_hash, display_name, role, status, created_at, updated_at)
VALUES (9001, 'admin@shopagent.local', @pwd, 'Super Admin', 'super_admin', 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

-- ---------------------------------------------------------------------------
-- Users (align frontend mock accounts)
-- ---------------------------------------------------------------------------

INSERT INTO users (
  id, public_id, email, password_hash, nickname, locale, status,
  inviter_user_id, share_program_enabled, created_at, updated_at
) VALUES
  (1001, 'usr_1001', 'admin@shopagent.local', @pwd, 'Admin', 'zh', 'active', NULL, 0, NOW(), NOW()),
  (1002, '287645173', 'demo@shopagent.test', @pwd, 'Demo User', 'en', 'active', NULL, 1, NOW(), NOW()),
  (1003, '384921056', 'basic@shopagent.test', @pwd, 'Basic User', 'en', 'active', NULL, 0, NOW(), NOW())
ON DUPLICATE KEY UPDATE
  public_id = VALUES(public_id),
  password_hash = VALUES(password_hash),
  share_program_enabled = VALUES(share_program_enabled),
  updated_at = NOW();

INSERT INTO point_accounts (user_id, available_points, frozen_points, total_recharge_points, total_consumed_points, version, updated_at)
VALUES
  (1001, 999999, 0, 999999, 0, 0, NOW()),
  (1002, 50000, 0, 50000, 0, 0, NOW()),
  (1003, 1000, 0, 1000, 0, 0, NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

INSERT INTO distributor_profiles (user_id, status, commission_rate, total_commission, available_commission, withdrawn_commission, enabled_at, updated_at)
VALUES (1002, 'active', 0.1000, 6850.00, 6850.00, 0.00, NOW(), NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

-- ---------------------------------------------------------------------------
-- Invitation codes
-- ---------------------------------------------------------------------------

INSERT INTO invitation_codes (id, code, code_type, created_by_user_id, distributor_user_id, max_uses, used_count, status, created_at, updated_at)
VALUES
  (2001, 'SHOP-2026', 'register', 1001, NULL, 9999, 0, 'active', NOW(), NOW()),
  (2002, 'SHOP-287645173', 'distributor', 1001, 1002, 9999, 0, 'active', NOW(), NOW()),
  (2003, 'MVP-ONCE-2026', 'register', 1001, NULL, 1, 0, 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

-- ---------------------------------------------------------------------------
-- AI features (15 featureCodes)
-- ---------------------------------------------------------------------------

INSERT INTO ai_features (id, feature_code, name_zh, name_en, category, status, point_multiplier, created_at, updated_at)
VALUES
  (3001, 'text_to_image', '文生图', 'Text to Image', 'free_image', 'active', 1.0000, NOW(), NOW()),
  (3002, 'image_edit', '图片编辑', 'Image Edit', 'free_image', 'active', 1.0000, NOW(), NOW()),
  (3003, 'reference_image', '图片融合', 'Reference Image', 'free_image', 'active', 1.0000, NOW(), NOW()),
  (3004, 'text_to_video', '文生视频', 'Text to Video', 'free_video', 'active', 1.0000, NOW(), NOW()),
  (3005, 'image_to_video', '图生视频', 'Image to Video', 'free_video', 'active', 1.0000, NOW(), NOW()),
  (3006, 'reference_video', '参考生视频', 'Reference Video', 'free_video', 'active', 1.0000, NOW(), NOW()),
  (3007, 'video_edit', '视频编辑', 'Video Edit', 'free_video', 'active', 1.0000, NOW(), NOW()),
  (3008, 'digital_human', '数字人', 'Digital Human', 'avatar', 'active', 1.2000, NOW(), NOW()),
  (3009, 'avatar_create', '创建形象', 'Avatar Create', 'avatar', 'active', 1.0000, NOW(), NOW()),
  (3010, 'voice_clone', '声音克隆', 'Voice Clone', 'avatar', 'active', 1.0000, NOW(), NOW()),
  (3011, 'image_set', '商品套图', 'Product Image Set', 'ecommerce_image', 'active', 1.0000, NOW(), NOW()),
  (3012, 'try_on', '虚拟试衣', 'Virtual Try On', 'ecommerce_image', 'active', 1.0000, NOW(), NOW()),
  (3013, 'viral_copy', '爆款复制', 'Viral Copy', 'ecommerce_video', 'active', 1.5000, NOW(), NOW()),
  (3014, 'viral_create', '爆款创作', 'Viral Create', 'ecommerce_video', 'active', 1.5000, NOW(), NOW()),
  (3015, 'translate', '视频翻译', 'Video Translate', 'ecommerce_video', 'active', 1.3000, NOW(), NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

-- ---------------------------------------------------------------------------
-- Models & pricing (align frontend MODEL_SEED)
-- ---------------------------------------------------------------------------

INSERT INTO ai_models (id, model_code, display_name, provider, model_type, model_class, provider_model_code, status, nsfw_allowed, created_at, updated_at)
VALUES
  (4001, 'gpt-image-2', 'GPT Image 2', 'openai', 'image', 'A', 'gpt-image-2', 'active', 0, NOW(), NOW()),
  (4002, 'wan2.7', 'Wan 2.7', 'dashscope', 'video', 'A', 'wan2.7', 'active', 0, NOW(), NOW()),
  (4003, 'seedance-2-pro', 'Seedance 2.0 Pro', 'volc', 'video', 'A', 'seedance-2-pro', 'inactive', 0, NOW(), NOW())
ON DUPLICATE KEY UPDATE
  display_name = VALUES(display_name),
  status = VALUES(status),
  updated_at = NOW();

INSERT INTO model_capabilities (id, model_id, capability, max_reference_images, max_reference_videos, supported_ratios, supported_resolutions, duration_min, duration_max)
VALUES
  (5001, 4001, 'text_to_image', 10, 0, '["1:1","4:3","16:9"]', '["1024x1024","2048x2048"]', NULL, NULL),
  (5002, 4001, 'image_edit', 10, 0, '["1:1","4:3","16:9"]', '["1024x1024","2048x2048"]', NULL, NULL),
  (5003, 4001, 'reference_image', 10, 0, '["1:1","4:3","16:9"]', '["1024x1024","2048x2048"]', NULL, NULL),
  (5004, 4002, 'text_to_video', 3, 1, '["16:9","9:16","1:1"]', '["720p","1080p"]', 4, 15),
  (5005, 4002, 'image_to_video', 3, 1, '["16:9","9:16","1:1"]', '["720p","1080p"]', 4, 15),
  (5006, 4002, 'reference_video', 3, 1, '["16:9","9:16","1:1"]', '["720p","1080p"]', 4, 15),
  (5007, 4003, 'text_to_video', 0, 0, '["16:9"]', '["720p"]', 4, 12)
ON DUPLICATE KEY UPDATE
  capability = VALUES(capability),
  max_reference_images = VALUES(max_reference_images),
  max_reference_videos = VALUES(max_reference_videos),
  supported_ratios = VALUES(supported_ratios),
  supported_resolutions = VALUES(supported_resolutions),
  duration_min = VALUES(duration_min),
  duration_max = VALUES(duration_max);

INSERT INTO model_pricing_rules (id, model_id, capability, resolution, aspect_ratio, duration_seconds, base_points, priority, effective_from, status)
VALUES
  (6001, 4001, 'text_to_image', '1024x1024', '1:1', NULL, 20, 100, '2026-01-01 00:00:00', 'active'),
  (6002, 4002, 'text_to_video', '720p', '16:9', 5, 68, 100, '2026-01-01 00:00:00', 'active'),
  (6003, 4003, 'text_to_video', '720p', '16:9', 5, 120, 100, '2026-01-01 00:00:00', 'active')
ON DUPLICATE KEY UPDATE base_points = VALUES(base_points);

INSERT INTO feature_model_mappings (id, feature_id, model_id, stage_code, is_selectable, is_default, sort_order, status, created_at, updated_at)
VALUES
  (7001, 3001, 4001, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7002, 3002, 4001, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7003, 3003, 4001, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7004, 3004, 4002, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7005, 3005, 4002, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7006, 3006, 4002, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7007, 3004, 4003, 'generate', 1, 0, 2, 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

INSERT INTO providers (id, provider_code, display_name, status, created_at, updated_at)
VALUES
  (8001, 'mock', 'Mock Provider', 'active', NOW(), NOW()),
  (8002, 'dashscope', 'DashScope', 'active', NOW(), NOW()),
  (8003, 'volc', 'Volcengine', 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

INSERT INTO point_packages (id, code, name, points, bonus_points, price, currency, region_type, sort_order, status, created_at, updated_at)
VALUES
  (9001, 'starter_100', 'Starter 100', 100, 10, 9.99, 'USD', 'international', 1, 'active', NOW(), NOW()),
  (9002, 'pro_500', 'Pro 500', 500, 80, 39.99, 'USD', 'international', 2, 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE updated_at = NOW();

INSERT INTO system_configs (id, config_key, config_value, description, created_at, updated_at)
VALUES
  (9101, 'commission_rate_bps', '1000', 'Default commission 10% (FR-10 placeholder)', NOW(), NOW()),
  (9102, 'withdrawal_min_hkd', '100', 'Minimum withdrawal amount HKD', NOW(), NOW()),
  (
    9103,
    'site_announcement',
    JSON_OBJECT(
      'version', 1,
      'titleZh', '公告与帮助',
      'titleEn', 'Announcements & Help',
      'bodyZh', '1. 首次登录网站会自动显示本弹窗；有新的公告也会自动显示。\n2. 邀请制注册：需有效邀请码方可创建账号。\n3. 创作任务消耗积分，失败将按规则退还。',
      'bodyEn', '1. This dialog appears on first visit; new announcements will show automatically.\n2. Invitation-only registration requires a valid invite code.\n3. Tasks consume points; refunds apply on failure per policy.',
      'enabled', true
    ),
    'Site announcement & help modal content',
    NOW(),
    NOW()
  )
ON DUPLICATE KEY UPDATE updated_at = NOW();

-- Snowflake ID smoke row (quote)
INSERT INTO quotes (
  id, quote_no, user_id, feature_id, model_id, feature_code, model_code,
  input_hash, input_snapshot, pricing_snapshot, estimated_points, breakdown,
  status, expires_at, created_at
) VALUES (
  920000000000000001,
  'quote_seed_smoke',
  1002,
  3001,
  4001,
  'text_to_image',
  'gpt-image-2',
  SHA2('seed-smoke', 256),
  '{"featureCode":"text_to_image","modelCode":"gpt-image-2"}',
  '{"basePoints":20}',
  20,
  '{"model":"gpt-image-2","featureMultiplier":1}',
  'active',
  DATE_ADD(NOW(), INTERVAL 10 MINUTE),
  NOW()
) ON DUPLICATE KEY UPDATE expires_at = VALUES(expires_at);

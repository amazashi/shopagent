-- ShopAgent: expand models from 2026-07-13 re-probe
-- Requires: 001_mvp + 002_full (+ full seed)
-- Verified OK: qwen*, wan2.7-t2v, happyhorse, wan2.7-image-pro, seedance 2.0/fast,
--              veo3.1-fast/pro, gpt-image-2 (openai-hk), seedream-4.5 (2048)
-- Failed this run: HiFly 401, Apilio image connection (video OK)

SET NAMES utf8mb4;

-- Keep legacy rows but point them at real upstream codes where useful
UPDATE ai_models
SET provider = 'openai',
    provider_model_code = 'gpt-image-2',
    display_name = 'GPT Image 2',
    model_type = 'image',
    model_class = 'A',
    status = 'active',
    updated_at = NOW()
WHERE model_code = 'gpt-image-2';

UPDATE ai_models
SET provider = 'dashscope',
    provider_model_code = 'wan2.7-t2v',
    display_name = 'Wan 2.7 (legacy)',
    model_type = 'video',
    model_class = 'A',
    status = 'inactive',
    updated_at = NOW()
WHERE model_code = 'wan2.7';

UPDATE ai_models
SET provider = 'volc',
    provider_model_code = 'doubao-seedance-2-0-260128',
    display_name = 'Seedance 2.0 Pro (legacy)',
    model_type = 'video',
    model_class = 'A',
    status = 'inactive',
    updated_at = NOW()
WHERE model_code = 'seedance-2-pro';

-- New models (fixed ids 4101+)
INSERT INTO ai_models (
  id, model_code, display_name, provider, model_type, model_class,
  provider_model_code, status, nsfw_allowed, created_at, updated_at
) VALUES
  (4101, 'qwen3.7-plus', 'Qwen3.7 Plus', 'dashscope', 'text', 'A', 'qwen3.7-plus', 'active', 0, NOW(), NOW()),
  (4102, 'qwen-plus', 'Qwen Plus', 'dashscope', 'text', 'A', 'qwen-plus', 'active', 0, NOW(), NOW()),
  (4103, 'qwen3.5-omni-plus', 'Qwen3.5 Omni Plus', 'dashscope', 'multimodal', 'A', 'qwen3.5-omni-plus', 'active', 0, NOW(), NOW()),
  (4104, 'wan2.7-t2v', 'Wan 2.7 Text-to-Video', 'dashscope', 'video', 'A', 'wan2.7-t2v', 'active', 0, NOW(), NOW()),
  (4105, 'happyhorse-1.1-t2v', 'HappyHorse 1.1', 'dashscope', 'video', 'A', 'happyhorse-1.1-t2v', 'active', 0, NOW(), NOW()),
  (4106, 'wan2.7-image-pro', 'Wan 2.7 Image Pro', 'dashscope', 'image', 'A', 'wan2.7-image-pro', 'active', 0, NOW(), NOW()),
  (4107, 'doubao-seedance-2.0-fast', 'Doubao Seedance 2.0 Fast', 'volc', 'video', 'A', 'doubao-seedance-2-0-fast-260128', 'active', 0, NOW(), NOW()),
  (4108, 'doubao-seedance-2.0', 'Doubao Seedance 2.0', 'volc', 'video', 'A', 'doubao-seedance-2-0-260128', 'active', 0, NOW(), NOW()),
  (4109, 'veo3.1-fast', 'Veo 3.1 Fast', 'apilio', 'video', 'A', 'veo3.1-fast', 'active', 0, NOW(), NOW()),
  (4110, 'veo3.1-pro', 'Veo 3.1 Pro', 'apilio', 'video', 'A', 'veo3.1-pro', 'active', 0, NOW(), NOW()),
  (4111, 'doubao-seedream-4.5', 'Doubao Seedream 4.5', 'volc', 'image', 'A', 'doubao-seedream-4-5-251128', 'active', 0, NOW(), NOW()),
  (4112, 'hifly-digital-human', 'HiFly Digital Human', 'hifly', 'video', 'B', 'hifly-digital-human', 'active', 0, NOW(), NOW()),
  -- DOCX says iFlytek, but the verified domain/protocol belongs to SoundView
  (4113, 'soundview-translate', 'SoundView Video Translate', 'soundview', 'video', 'B', 'soundview-translate', 'active', 0, NOW(), NOW()),
  (4114, 'soundview-erase', 'SoundView Smart Erase', 'soundview', 'video', 'B', 'soundview-erase', 'active', 0, NOW(), NOW())
ON DUPLICATE KEY UPDATE
  display_name = VALUES(display_name),
  provider = VALUES(provider),
  model_type = VALUES(model_type),
  model_class = VALUES(model_class),
  provider_model_code = VALUES(provider_model_code),
  status = VALUES(status),
  updated_at = NOW();

-- Capabilities
INSERT INTO model_capabilities (
  id, model_id, capability, max_reference_images, max_reference_videos,
  supported_ratios, supported_resolutions, duration_min, duration_max
) VALUES
  -- text / multimodal
  (5101, 4101, 'text_generation', 0, 0, NULL, NULL, NULL, NULL),
  (5102, 4102, 'text_generation', 0, 0, NULL, NULL, NULL, NULL),
  (5103, 4103, 'video_understand', 0, 1, NULL, NULL, NULL, NULL),
  (5104, 4103, 'text_generation', 0, 0, NULL, NULL, NULL, NULL),
  -- video
  (5105, 4104, 'text_to_video', 0, 0, '["16:9","9:16","1:1"]', '["720p","1080p"]', 4, 15),
  (5106, 4105, 'text_to_video', 0, 0, '["16:9","9:16","1:1"]', '["720p","1080p"]', 4, 12),
  (5107, 4107, 'text_to_video', 0, 0, '["16:9","9:16","1:1"]', '["720p","1080p"]', 4, 12),
  (5108, 4108, 'text_to_video', 0, 0, '["16:9","9:16","1:1"]', '["720p","1080p"]', 4, 12),
  (5109, 4109, 'text_to_video', 3, 0, '["16:9","9:16","1:1"]', '["720p","1080p"]', 4, 8),
  (5110, 4110, 'text_to_video', 3, 0, '["16:9","9:16","1:1"]', '["720p","1080p"]', 4, 8),
  -- image
  (5111, 4106, 'text_to_image', 4, 0, '["1:1","4:3","16:9","9:16"]', '["1024x1024","2048x2048"]', NULL, NULL),
  (5112, 4106, 'image_edit', 4, 0, '["1:1","4:3","16:9"]', '["1024x1024","2048x2048"]', NULL, NULL),
  (5113, 4106, 'reference_image', 4, 0, '["1:1","4:3","16:9"]', '["1024x1024","2048x2048"]', NULL, NULL),
  (5114, 4111, 'text_to_image', 4, 0, '["1:1","4:3","16:9","9:16"]', '["2048x2048","4096x4096"]', NULL, NULL),
  (5115, 4111, 'image_edit', 4, 0, '["1:1","4:3","16:9"]', '["2048x2048"]', NULL, NULL),
  (5116, 4111, 'reference_image', 4, 0, '["1:1","4:3","16:9"]', '["2048x2048"]', NULL, NULL),
  (5117, 4112, 'digital_human', 1, 0, NULL, NULL, 5, 1800),
  (5118, 4113, 'translate', 0, 1, NULL, NULL, NULL, NULL),
  (5119, 4114, 'video_edit', 0, 1, NULL, NULL, NULL, NULL)
ON DUPLICATE KEY UPDATE
  capability = VALUES(capability),
  max_reference_images = VALUES(max_reference_images),
  max_reference_videos = VALUES(max_reference_videos),
  supported_ratios = VALUES(supported_ratios),
  supported_resolutions = VALUES(supported_resolutions),
  duration_min = VALUES(duration_min),
  duration_max = VALUES(duration_max);

-- Pricing (placeholder ops points; adjust in admin later)
INSERT INTO model_pricing_rules (
  id, model_id, capability, resolution, aspect_ratio, duration_seconds,
  base_points, priority, effective_from, status
) VALUES
  (6101, 4101, 'text_generation', NULL, NULL, NULL, 2, 100, '2026-01-01 00:00:00', 'active'),
  (6102, 4102, 'text_generation', NULL, NULL, NULL, 1, 100, '2026-01-01 00:00:00', 'active'),
  (6103, 4103, 'video_understand', NULL, NULL, NULL, 8, 100, '2026-01-01 00:00:00', 'active'),
  (6104, 4104, 'text_to_video', '720p', '16:9', 5, 68, 100, '2026-01-01 00:00:00', 'active'),
  (6105, 4105, 'text_to_video', '720p', '16:9', 5, 60, 100, '2026-01-01 00:00:00', 'active'),
  (6106, 4106, 'text_to_image', '1024x1024', '1:1', NULL, 18, 100, '2026-01-01 00:00:00', 'active'),
  (6107, 4107, 'text_to_video', '720p', '16:9', 5, 55, 100, '2026-01-01 00:00:00', 'active'),
  (6108, 4108, 'text_to_video', '720p', '16:9', 5, 80, 100, '2026-01-01 00:00:00', 'active'),
  (6109, 4109, 'text_to_video', '720p', '16:9', 8, 90, 100, '2026-01-01 00:00:00', 'active'),
  (6110, 4110, 'text_to_video', '720p', '16:9', 8, 140, 100, '2026-01-01 00:00:00', 'active'),
  (6111, 4111, 'text_to_image', '2048x2048', '1:1', NULL, 25, 100, '2026-01-01 00:00:00', 'active'),
  (6112, 4001, 'text_to_image', '1024x1024', '1:1', NULL, 20, 100, '2026-01-01 00:00:00', 'active'),
  (6113, 4113, 'translate', NULL, NULL, NULL, 68, 100, '2026-01-01 00:00:00', 'active'),
  (6114, 4114, 'video_edit', NULL, NULL, NULL, 68, 100, '2026-01-01 00:00:00', 'active'),
  (6115, 4112, 'digital_human', NULL, NULL, NULL, 68, 100, '2026-01-01 00:00:00', 'active')
ON DUPLICATE KEY UPDATE
  base_points = VALUES(base_points),
  status = VALUES(status);

-- Feature mappings (3001 text_to_image, 3002 image_edit, 3003 reference_image, 3004 text_to_video ...)
INSERT INTO feature_model_mappings (
  id, feature_id, model_id, stage_code, is_selectable, is_default, sort_order, status, created_at, updated_at
) VALUES
  -- image features
  (7101, 3001, 4001, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7102, 3001, 4106, 'generate', 1, 0, 2, 'active', NOW(), NOW()),
  (7103, 3001, 4111, 'generate', 1, 0, 3, 'active', NOW(), NOW()),
  (7104, 3002, 4001, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7105, 3002, 4106, 'generate', 1, 0, 2, 'active', NOW(), NOW()),
  (7106, 3002, 4111, 'generate', 1, 0, 3, 'active', NOW(), NOW()),
  (7107, 3003, 4001, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7108, 3003, 4106, 'generate', 1, 0, 2, 'active', NOW(), NOW()),
  (7109, 3003, 4111, 'generate', 1, 0, 3, 'active', NOW(), NOW()),
  -- video features
  (7110, 3004, 4104, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7111, 3004, 4105, 'generate', 1, 0, 2, 'active', NOW(), NOW()),
  (7112, 3004, 4107, 'generate', 1, 0, 3, 'active', NOW(), NOW()),
  (7113, 3004, 4108, 'generate', 1, 0, 4, 'active', NOW(), NOW()),
  (7114, 3004, 4109, 'generate', 1, 0, 5, 'active', NOW(), NOW()),
  (7115, 3004, 4110, 'generate', 1, 0, 6, 'active', NOW(), NOW()),
  (7116, 3005, 4104, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7117, 3005, 4109, 'generate', 1, 0, 2, 'active', NOW(), NOW()),
  (7118, 3006, 4104, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  -- digital human / translate
  (7119, 3008, 4112, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7120, 3015, 4113, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7121, 3007, 4114, 'generate', 1, 1, 1, 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE
  is_selectable = VALUES(is_selectable),
  is_default = VALUES(is_default),
  sort_order = VALUES(sort_order),
  status = VALUES(status),
  updated_at = NOW();

-- Providers catalog
INSERT INTO providers (id, provider_code, display_name, status, created_at, updated_at) VALUES
  (8001, 'mock', 'Mock Provider', 'active', NOW(), NOW()),
  (8002, 'dashscope', 'DashScope (Aliyun)', 'active', NOW(), NOW()),
  (8003, 'volc', 'Volcengine Ark', 'active', NOW(), NOW()),
  (8004, 'apilio', 'Apilio', 'active', NOW(), NOW()),
  (8005, 'openai', 'OpenAI-compatible', 'active', NOW(), NOW()),
  (8006, 'openai_hk', 'OpenAI-HK', 'active', NOW(), NOW()),
  (8007, 'hifly', 'HiFly', 'active', NOW(), NOW()),
  (8008, 'soundview', 'SoundView', 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE
  display_name = VALUES(display_name),
  status = VALUES(status),
  updated_at = NOW();

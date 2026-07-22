-- HiFly reusable-resource training and documented generative video-edit mappings.
-- Safe to re-run.

SET NAMES utf8mb4;

INSERT INTO ai_models (
  id, model_code, display_name, provider, model_type, model_class,
  provider_model_code, status, nsfw_allowed, created_at, updated_at
) VALUES
  (4115, 'hifly-avatar-create', 'HiFly Avatar Training', 'hifly', 'avatar', 'B', 'hifly-avatar-create', 'active', 0, NOW(), NOW()),
  (4116, 'hifly-voice-clone', 'HiFly Voice Clone', 'hifly', 'audio', 'B', 'hifly-voice-clone', 'active', 0, NOW(), NOW()),
  (4117, 'wan2.7-videoedit', 'Wan 2.7', 'dashscope', 'video', 'A', 'wan2.7-videoedit', 'active', 0, NOW(), NOW()),
  -- Product label follows the requirement; provider code follows the official edit API.
  (4118, 'happyhorse-1.1-video-edit', 'HappyHorse 1.1', 'dashscope', 'video', 'A', 'happyhorse-1.0-video-edit', 'active', 0, NOW(), NOW())
ON DUPLICATE KEY UPDATE
  display_name = VALUES(display_name),
  provider = VALUES(provider),
  model_type = VALUES(model_type),
  model_class = VALUES(model_class),
  provider_model_code = VALUES(provider_model_code),
  status = VALUES(status),
  updated_at = NOW();

INSERT INTO model_capabilities (
  id, model_id, capability, max_reference_images, max_reference_videos,
  max_reference_audios, supported_ratios, supported_resolutions,
  duration_min, duration_max
) VALUES
  (5120, 4115, 'avatar_create', 1, 1, 0, NULL, NULL, 5, 1800),
  (5121, 4116, 'voice_clone', 0, 0, 1, NULL, NULL, 5, 180),
  (5123, 4117, 'video_edit', 4, 1, 0, NULL, '["720p"]', NULL, NULL),
  (5124, 4118, 'video_edit', 5, 1, 0, NULL, '["720p"]', NULL, NULL)
ON DUPLICATE KEY UPDATE
  capability = VALUES(capability),
  max_reference_images = VALUES(max_reference_images),
  max_reference_videos = VALUES(max_reference_videos),
  max_reference_audios = VALUES(max_reference_audios),
  duration_min = VALUES(duration_min),
  duration_max = VALUES(duration_max);

INSERT INTO model_pricing_rules (
  id, model_id, capability, resolution, aspect_ratio, duration_seconds,
  base_points, priority, effective_from, status
) VALUES
  (6116, 4115, 'avatar_create', NULL, NULL, NULL, 68, 100, '2026-01-01 00:00:00', 'active'),
  (6117, 4116, 'voice_clone', NULL, NULL, NULL, 68, 100, '2026-01-01 00:00:00', 'active'),
  (6119, 4117, 'video_edit', '720p', NULL, NULL, 80, 100, '2026-01-01 00:00:00', 'active'),
  (6120, 4118, 'video_edit', '720p', NULL, NULL, 80, 100, '2026-01-01 00:00:00', 'active')
ON DUPLICATE KEY UPDATE
  base_points = VALUES(base_points),
  status = VALUES(status);

INSERT INTO feature_model_mappings (
  id, feature_id, model_id, stage_code, is_selectable, is_default,
  sort_order, status, created_at, updated_at
) VALUES
  (7122, 3009, 4115, 'train', 1, 1, 1, 'active', NOW(), NOW()),
  (7123, 3010, 4116, 'train', 1, 1, 1, 'active', NOW(), NOW()),
  (7125, 3007, 4117, 'generate', 1, 0, 3, 'active', NOW(), NOW()),
  (7126, 3007, 4118, 'generate', 1, 0, 4, 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE
  is_selectable = VALUES(is_selectable),
  is_default = VALUES(is_default),
  sort_order = VALUES(sort_order),
  status = VALUES(status),
  updated_at = NOW();

-- Seedance 2.0 officially accepts reference_video/reference_image in the same
-- content-generation endpoint and supports editing by prompt.
INSERT INTO model_capabilities (
  id, model_id, capability, max_reference_images, max_reference_videos,
  max_reference_audios, supported_ratios, supported_resolutions,
  duration_min, duration_max
) VALUES
  (5122, 4108, 'video_edit', 9, 1, 0, '["1:1","4:3","3:4","16:9","9:16"]', '["720p","1080p"]', 4, 15)
ON DUPLICATE KEY UPDATE
  max_reference_images = VALUES(max_reference_images),
  max_reference_videos = VALUES(max_reference_videos),
  supported_ratios = VALUES(supported_ratios),
  supported_resolutions = VALUES(supported_resolutions),
  duration_min = VALUES(duration_min),
  duration_max = VALUES(duration_max);

INSERT INTO model_pricing_rules (
  id, model_id, capability, resolution, aspect_ratio, duration_seconds,
  base_points, priority, effective_from, status
) VALUES
  (6118, 4108, 'video_edit', '720p', '16:9', 5, 80, 100, '2026-01-01 00:00:00', 'active')
ON DUPLICATE KEY UPDATE base_points = VALUES(base_points), status = VALUES(status);

INSERT INTO feature_model_mappings (
  id, feature_id, model_id, stage_code, is_selectable, is_default,
  sort_order, status, created_at, updated_at
) VALUES
  (7124, 3007, 4108, 'generate', 1, 0, 2, 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE
  is_selectable = VALUES(is_selectable),
  is_default = VALUES(is_default),
  sort_order = VALUES(sort_order),
  status = VALUES(status),
  updated_at = NOW();

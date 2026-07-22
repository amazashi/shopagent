-- Reference-to-video media limits from the product capability matrix.
-- Seedance 1.5 Pro is intentionally absent because it does not support this feature.
-- Safe to re-run.

SET NAMES utf8mb4;

INSERT INTO model_capabilities (
  id, model_id, capability, max_reference_images, max_reference_videos,
  max_reference_audios, supported_ratios, supported_resolutions,
  duration_min, duration_max, config
) VALUES
  -- Wan accepts reference images + videos with a combined maximum of 5,
  -- plus one optional reference voice.
  (5125, 4104, 'reference_video', 5, 5, 1, '["1:1","4:3","3:4","16:9","9:16"]', '["720p","1080p"]', 2, 15, '{"maxReferenceMediaTotal":5,"requiresVisualReference":true}'),
  (5126, 4105, 'reference_video', 9, 0, 0, '["1:1","4:3","3:4","16:9","9:16"]', '["720p","1080p"]', 3, 15, NULL),
  (5127, 4107, 'reference_video', 9, 3, 3, '["1:1","4:3","3:4","16:9","9:16"]', '["720p"]', 4, 15, NULL),
  (5128, 4108, 'reference_video', 9, 3, 3, '["1:1","4:3","3:4","16:9","9:16"]', '["720p","1080p"]', 4, 15, NULL),
  (5129, 4109, 'reference_video', 3, 0, 0, '["16:9","9:16"]', '["720p","1080p"]', 4, 8, NULL)
ON DUPLICATE KEY UPDATE
  max_reference_images = VALUES(max_reference_images),
  max_reference_videos = VALUES(max_reference_videos),
  max_reference_audios = VALUES(max_reference_audios),
  supported_ratios = VALUES(supported_ratios),
  supported_resolutions = VALUES(supported_resolutions),
  duration_min = VALUES(duration_min),
  duration_max = VALUES(duration_max),
  config = VALUES(config);

INSERT INTO feature_model_mappings (
  id, feature_id, model_id, stage_code, is_selectable, is_default,
  sort_order, status, created_at, updated_at
) VALUES
  (7130, 3006, 4105, 'generate', 1, 0, 2, 'active', NOW(), NOW()),
  (7131, 3006, 4107, 'generate', 1, 0, 3, 'active', NOW(), NOW()),
  (7132, 3006, 4108, 'generate', 1, 0, 4, 'active', NOW(), NOW()),
  (7133, 3006, 4109, 'generate', 1, 0, 5, 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE
  is_selectable = VALUES(is_selectable),
  is_default = VALUES(is_default),
  sort_order = VALUES(sort_order),
  status = VALUES(status),
  updated_at = NOW();

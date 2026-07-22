-- Correct legacy provider naming and activate the verified SoundView workflows.
SET NAMES utf8mb4;

UPDATE ai_models
SET model_code = 'soundview-translate',
    display_name = 'SoundView Video Translate',
    provider = 'soundview',
    model_type = 'video',
    provider_model_code = 'soundview-translate',
    status = 'active',
    updated_at = NOW()
WHERE id = 4113 OR model_code = 'iflytek-translate';

UPDATE ai_models
SET model_code = 'soundview-erase',
    display_name = 'SoundView Smart Erase',
    provider = 'soundview',
    model_type = 'video',
    provider_model_code = 'soundview-erase',
    status = 'active',
    updated_at = NOW()
WHERE id = 4114 OR model_code = 'iflytek-erase';

UPDATE model_capabilities SET capability = 'translate' WHERE model_id = 4113;
UPDATE model_capabilities SET capability = 'video_edit' WHERE model_id = 4114;

INSERT INTO model_pricing_rules (
  id, model_id, capability, resolution, aspect_ratio, duration_seconds,
  base_points, priority, effective_from, status
) VALUES
  (6113, 4113, 'translate', NULL, NULL, NULL, 68, 100, '2026-01-01 00:00:00', 'active'),
  (6114, 4114, 'video_edit', NULL, NULL, NULL, 68, 100, '2026-01-01 00:00:00', 'active')
ON DUPLICATE KEY UPDATE
  capability = VALUES(capability),
  base_points = VALUES(base_points),
  status = VALUES(status);

INSERT INTO feature_model_mappings (
  id, feature_id, model_id, stage_code, is_selectable, is_default,
  sort_order, status, created_at, updated_at
) VALUES
  (7120, 3015, 4113, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7121, 3007, 4114, 'generate', 1, 1, 1, 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE
  is_selectable = VALUES(is_selectable),
  is_default = VALUES(is_default),
  sort_order = VALUES(sort_order),
  status = VALUES(status),
  updated_at = NOW();

UPDATE providers
SET status = 'inactive', updated_at = NOW()
WHERE provider_code = 'iflytek';

INSERT INTO providers (
  id, provider_code, display_name, status, created_at, updated_at
) VALUES (8009, 'soundview', 'SoundView', 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE
  display_name = VALUES(display_name),
  status = VALUES(status),
  updated_at = NOW();

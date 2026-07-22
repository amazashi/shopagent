-- Enable HiFly digital-human generation after the real Worker adapter is available.
-- Safe to re-run on an existing seeded database.

INSERT INTO ai_models (
  id, model_code, display_name, provider, model_type, model_class,
  provider_model_code, status, nsfw_allowed, created_at, updated_at
) VALUES (
  4112, 'hifly-digital-human', 'HiFly Digital Human', 'hifly', 'video', 'B',
  'hifly-digital-human', 'active', 0, NOW(), NOW()
)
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
  supported_ratios, supported_resolutions, duration_min, duration_max
) VALUES (
  5117, 4112, 'digital_human', 1, 0, NULL, NULL, 5, 1800
)
ON DUPLICATE KEY UPDATE
  capability = VALUES(capability),
  max_reference_images = VALUES(max_reference_images),
  max_reference_videos = VALUES(max_reference_videos),
  supported_ratios = VALUES(supported_ratios),
  supported_resolutions = VALUES(supported_resolutions),
  duration_min = VALUES(duration_min),
  duration_max = VALUES(duration_max);

INSERT INTO model_pricing_rules (
  id, model_id, capability, resolution, aspect_ratio, duration_seconds,
  base_points, priority, effective_from, status
) VALUES (
  6115, 4112, 'digital_human', NULL, NULL, NULL,
  68, 100, '2026-01-01 00:00:00', 'active'
)
ON DUPLICATE KEY UPDATE
  base_points = VALUES(base_points),
  status = VALUES(status);

INSERT INTO feature_model_mappings (
  id, feature_id, model_id, stage_code, is_selectable, is_default,
  sort_order, status, created_at, updated_at
) VALUES (
  7119, 3008, 4112, 'generate', 1, 1,
  1, 'active', NOW(), NOW()
)
ON DUPLICATE KEY UPDATE
  is_selectable = VALUES(is_selectable),
  is_default = VALUES(is_default),
  sort_order = VALUES(sort_order),
  status = VALUES(status),
  updated_at = NOW();

INSERT INTO providers (
  id, provider_code, display_name, status, created_at, updated_at
) VALUES (
  8007, 'hifly', 'HiFly', 'active', NOW(), NOW()
)
ON DUPLICATE KEY UPDATE
  display_name = VALUES(display_name),
  status = VALUES(status),
  updated_at = NOW();

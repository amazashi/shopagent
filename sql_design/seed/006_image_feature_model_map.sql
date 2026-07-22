-- Feature-model maps for ecommerce image features
INSERT INTO feature_model_mappings (
  id, feature_id, model_id, stage_code, is_selectable, is_default, sort_order, status, created_at, updated_at
) VALUES
  (7301, 3012, 4001, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7302, 3012, 4106, 'generate', 1, 0, 2, 'active', NOW(), NOW()),
  (7303, 3012, 4111, 'generate', 1, 0, 3, 'active', NOW(), NOW()),
  (7311, 3011, 4001, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7312, 3011, 4106, 'generate', 1, 0, 2, 'active', NOW(), NOW()),
  (7313, 3011, 4111, 'generate', 1, 0, 3, 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE
  is_selectable = VALUES(is_selectable),
  is_default = VALUES(is_default),
  status = VALUES(status),
  updated_at = NOW();

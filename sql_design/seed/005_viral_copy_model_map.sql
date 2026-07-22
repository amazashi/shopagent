-- Map viral_copy / viral_create to video generation models
INSERT INTO feature_model_mappings (
  id, feature_id, model_id, stage_code, is_selectable, is_default, sort_order, status, created_at, updated_at
) VALUES
  (7201, 3013, 4104, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7202, 3013, 4105, 'generate', 1, 0, 2, 'active', NOW(), NOW()),
  (7203, 3013, 4107, 'generate', 1, 0, 3, 'active', NOW(), NOW()),
  (7204, 3013, 4108, 'generate', 1, 0, 4, 'active', NOW(), NOW()),
  (7205, 3013, 4109, 'generate', 1, 0, 5, 'active', NOW(), NOW()),
  (7206, 3013, 4110, 'generate', 1, 0, 6, 'active', NOW(), NOW()),
  (7211, 3014, 4104, 'generate', 1, 1, 1, 'active', NOW(), NOW()),
  (7212, 3014, 4107, 'generate', 1, 0, 2, 'active', NOW(), NOW()),
  (7213, 3014, 4109, 'generate', 1, 0, 3, 'active', NOW(), NOW())
ON DUPLICATE KEY UPDATE
  is_selectable = VALUES(is_selectable),
  is_default = VALUES(is_default),
  sort_order = VALUES(sort_order),
  status = VALUES(status),
  updated_at = NOW();

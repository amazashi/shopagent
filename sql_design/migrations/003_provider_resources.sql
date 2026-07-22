-- Provider-backed reusable resources (HiFly avatars / cloned voices).
-- Safe to re-run after 002_full.

SET NAMES utf8mb4;

SET @display_name_exists = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'media_assets' AND column_name = 'display_name'
);
SET @display_name_sql = IF(
  @display_name_exists = 0,
  'ALTER TABLE media_assets ADD COLUMN display_name VARCHAR(100) NULL AFTER user_id',
  'SELECT 1'
);
PREPARE display_name_stmt FROM @display_name_sql;
EXECUTE display_name_stmt;
DEALLOCATE PREPARE display_name_stmt;

SET @provider_exists = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'media_assets' AND column_name = 'provider'
);
SET @provider_sql = IF(
  @provider_exists = 0,
  'ALTER TABLE media_assets ADD COLUMN provider VARCHAR(32) NULL AFTER source_type',
  'SELECT 1'
);
PREPARE provider_stmt FROM @provider_sql;
EXECUTE provider_stmt;
DEALLOCATE PREPARE provider_stmt;

SET @provider_resource_id_exists = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'media_assets' AND column_name = 'provider_resource_id'
);
SET @provider_resource_id_sql = IF(
  @provider_resource_id_exists = 0,
  'ALTER TABLE media_assets ADD COLUMN provider_resource_id VARCHAR(191) NULL AFTER provider',
  'SELECT 1'
);
PREPARE provider_resource_id_stmt FROM @provider_resource_id_sql;
EXECUTE provider_resource_id_stmt;
DEALLOCATE PREPARE provider_resource_id_stmt;

SET @provider_resource_index_exists = (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'media_assets'
    AND index_name = 'idx_asset_provider_resource'
);
SET @provider_resource_index_sql = IF(
  @provider_resource_index_exists = 0,
  'CREATE INDEX idx_asset_provider_resource ON media_assets(provider, provider_resource_id)',
  'SELECT 1'
);
PREPARE provider_resource_stmt FROM @provider_resource_index_sql;
EXECUTE provider_resource_stmt;
DEALLOCATE PREPARE provider_resource_stmt;

INSERT INTO schema_migrations (version, applied_at)
VALUES ('003_provider_resources', NOW())
ON DUPLICATE KEY UPDATE applied_at = VALUES(applied_at);

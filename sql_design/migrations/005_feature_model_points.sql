-- Exact per-feature, per-model points shown to users and charged by quotes.

SET NAMES utf8mb4;

SET @points_exists = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'feature_model_mappings'
    AND column_name = 'points'
);
SET @points_sql = IF(
  @points_exists = 0,
  'ALTER TABLE feature_model_mappings ADD COLUMN points BIGINT UNSIGNED NULL AFTER constraints',
  'SELECT 1'
);
PREPARE points_stmt FROM @points_sql;
EXECUTE points_stmt;
DEALLOCATE PREPARE points_stmt;

INSERT INTO schema_migrations (version, applied_at)
VALUES ('005_feature_model_points', NOW())
ON DUPLICATE KEY UPDATE applied_at = VALUES(applied_at);

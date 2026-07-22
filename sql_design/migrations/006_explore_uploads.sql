SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS explore_uploads (
  id BIGINT UNSIGNED NOT NULL,
  admin_user_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(255) NOT NULL,
  media_type VARCHAR(16) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size BIGINT UNSIGNED NOT NULL,
  storage_provider VARCHAR(32) NOT NULL DEFAULT 'oss',
  bucket VARCHAR(100) NOT NULL,
  object_key VARCHAR(500) NOT NULL,
  url VARCHAR(1000) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'uploading',
  selected TINYINT(1) NOT NULL DEFAULT 1,
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_explore_upload_selected (selected, status, created_at),
  KEY idx_explore_upload_admin (admin_user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO schema_migrations (version, applied_at)
VALUES ('006_explore_uploads', NOW())
ON DUPLICATE KEY UPDATE applied_at = VALUES(applied_at);

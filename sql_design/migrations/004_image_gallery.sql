-- Persistent per-user image gallery.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS image_gallery_items (
  id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  asset_id BIGINT UNSIGNED NOT NULL,
  category VARCHAR(20) NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_gallery_user_asset (user_id, asset_id),
  KEY idx_gallery_user_category (user_id, category, created_at),
  CONSTRAINT fk_gallery_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_gallery_asset FOREIGN KEY (asset_id) REFERENCES media_assets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO schema_migrations (version, applied_at)
VALUES ('004_image_gallery', NOW())
ON DUPLICATE KEY UPDATE applied_at = VALUES(applied_at);

-- ShopAgent MVP Migration (001)
-- 基于 v2.md + open-questions 决策（2026-07-10）
-- 共 18 张表：15 核心 + 3 模型定价配置（OQ-B01）
-- MySQL 8.0+ / utf8mb4 / InnoDB

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ---------------------------------------------------------------------------
-- 1. Identity
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED PRIMARY KEY,
  email VARCHAR(191) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  nickname VARCHAR(100) NULL,
  avatar_url VARCHAR(500) NULL,
  locale VARCHAR(10) NOT NULL DEFAULT 'en',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  inviter_user_id BIGINT UNSIGNED NULL,
  email_verified_at DATETIME NULL,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_users_email (email),
  KEY idx_users_inviter (inviter_user_id),
  KEY idx_users_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS invitation_codes (
  id BIGINT UNSIGNED PRIMARY KEY,
  code VARCHAR(64) NOT NULL,
  code_type VARCHAR(32) NOT NULL DEFAULT 'register',
  created_by_user_id BIGINT UNSIGNED NULL,
  distributor_user_id BIGINT UNSIGNED NULL,
  campaign_name VARCHAR(100) NULL,
  max_uses INT NOT NULL DEFAULT 1,
  used_count INT NOT NULL DEFAULT 0,
  expires_at DATETIME NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_invitation_codes_code (code),
  KEY idx_invitation_status_expire (status, expires_at),
  KEY idx_invitation_distributor (distributor_user_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS invitation_records (
  id BIGINT UNSIGNED PRIMARY KEY,
  invitation_code_id BIGINT UNSIGNED NOT NULL,
  inviter_user_id BIGINT UNSIGNED NULL,
  invited_user_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  UNIQUE KEY uk_invited_user (invited_user_id),
  KEY idx_inviter_user (inviter_user_id),
  KEY idx_invitation_code (invitation_code_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 2. Billing
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS point_accounts (
  user_id BIGINT UNSIGNED PRIMARY KEY,
  available_points BIGINT NOT NULL DEFAULT 0,
  frozen_points BIGINT NOT NULL DEFAULT 0,
  total_recharge_points BIGINT NOT NULL DEFAULT 0,
  total_consumed_points BIGINT NOT NULL DEFAULT 0,
  version INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS point_transactions (
  id BIGINT UNSIGNED PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  transaction_no VARCHAR(64) NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL,
  type VARCHAR(32) NOT NULL,
  change_available BIGINT NOT NULL DEFAULT 0,
  change_frozen BIGINT NOT NULL DEFAULT 0,
  balance_available BIGINT NOT NULL,
  balance_frozen BIGINT NOT NULL,
  related_type VARCHAR(32) NULL,
  related_id BIGINT UNSIGNED NULL,
  remark VARCHAR(500) NULL,
  operator_user_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  UNIQUE KEY uk_point_transaction_no (transaction_no),
  UNIQUE KEY uk_points_idempotency (user_id, idempotency_key),
  KEY idx_point_user_created (user_id, created_at),
  KEY idx_point_user_type (user_id, type, created_at),
  KEY idx_point_related (related_type, related_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 3. AI Configuration (OQ-B01: 后台按模型配置积分)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS ai_features (
  id BIGINT UNSIGNED PRIMARY KEY,
  feature_code VARCHAR(64) NOT NULL,
  name_zh VARCHAR(100) NOT NULL,
  name_en VARCHAR(100) NOT NULL,
  category VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  point_multiplier DECIMAL(10,4) NOT NULL DEFAULT 1.0000,
  nsfw_allowed TINYINT NOT NULL DEFAULT 0,
  input_schema JSON NULL,
  config JSON NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_feature_code (feature_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ai_models (
  id BIGINT UNSIGNED PRIMARY KEY,
  model_code VARCHAR(100) NOT NULL,
  display_name VARCHAR(100) NOT NULL,
  provider VARCHAR(32) NOT NULL,
  model_type VARCHAR(32) NOT NULL,
  model_class VARCHAR(16) NULL,
  provider_model_code VARCHAR(191) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  nsfw_allowed TINYINT NOT NULL DEFAULT 0,
  default_params JSON NULL,
  config JSON NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_model_code (model_code),
  KEY idx_model_type_status (model_type, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS model_capabilities (
  id BIGINT UNSIGNED PRIMARY KEY,
  model_id BIGINT UNSIGNED NOT NULL,
  capability VARCHAR(50) NOT NULL,
  max_reference_images INT NOT NULL DEFAULT 0,
  max_reference_videos INT NOT NULL DEFAULT 0,
  max_reference_audios INT NOT NULL DEFAULT 0,
  supports_first_last_frame TINYINT NOT NULL DEFAULT 0,
  supports_audio TINYINT NOT NULL DEFAULT 0,
  duration_min INT NULL,
  duration_max INT NULL,
  supported_ratios JSON NULL,
  supported_resolutions JSON NULL,
  config JSON NULL,
  UNIQUE KEY uk_model_capability (model_id, capability)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS model_pricing_rules (
  id BIGINT UNSIGNED PRIMARY KEY,
  model_id BIGINT UNSIGNED NOT NULL,
  capability VARCHAR(50) NULL,
  resolution VARCHAR(30) NULL,
  aspect_ratio VARCHAR(20) NULL,
  duration_seconds INT NULL,
  base_points BIGINT NOT NULL,
  pricing_formula JSON NULL,
  priority INT NOT NULL DEFAULT 100,
  effective_from DATETIME NOT NULL,
  effective_to DATETIME NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  KEY idx_model_price_lookup (
    model_id, capability, status, effective_from, effective_to
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 4. Assets
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS media_assets (
  id BIGINT UNSIGNED PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  storage_provider VARCHAR(32) NOT NULL DEFAULT 'oss',
  bucket VARCHAR(100) NOT NULL,
  object_key VARCHAR(500) NOT NULL,
  url VARCHAR(1000) NULL,
  media_type VARCHAR(32) NOT NULL,
  mime_type VARCHAR(100) NULL,
  file_size BIGINT UNSIGNED NULL,
  width INT NULL,
  height INT NULL,
  duration_seconds DECIMAL(10,3) NULL,
  sha256 CHAR(64) NULL,
  source_type VARCHAR(32) NOT NULL DEFAULT 'user_upload',
  is_temporary TINYINT NOT NULL DEFAULT 0,
  expires_at DATETIME NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  KEY idx_asset_user_type (user_id, media_type),
  KEY idx_asset_sha256 (sha256),
  KEY idx_asset_expiry (is_temporary, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 5. Generation
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS generation_tasks (
  id BIGINT UNSIGNED PRIMARY KEY,
  task_no VARCHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  feature_id BIGINT UNSIGNED NOT NULL,
  selected_model_id BIGINT UNSIGNED NULL,
  parent_task_id BIGINT UNSIGNED NULL,
  title VARCHAR(255) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  settlement_status VARCHAR(32) NOT NULL DEFAULT 'none',
  priority INT NOT NULL DEFAULT 100,
  input_data JSON NOT NULL,
  output_data JSON NULL,
  pricing_snapshot JSON NOT NULL,
  feature_snapshot JSON NOT NULL,
  estimated_points BIGINT NOT NULL DEFAULT 0,
  frozen_points BIGINT NOT NULL DEFAULT 0,
  consumed_points BIGINT NOT NULL DEFAULT 0,
  progress TINYINT UNSIGNED NOT NULL DEFAULT 0,
  nsfw_mode TINYINT NOT NULL DEFAULT 0,
  error_code VARCHAR(100) NULL,
  error_message TEXT NULL,
  started_at DATETIME NULL,
  finished_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_generation_task_no (task_no),
  KEY idx_task_user_created (user_id, created_at),
  KEY idx_task_status_priority (status, priority, created_at),
  KEY idx_task_failed (status, finished_at),
  KEY idx_task_parent (parent_task_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS task_steps (
  id BIGINT UNSIGNED PRIMARY KEY,
  task_id BIGINT UNSIGNED NOT NULL,
  step_no INT NOT NULL,
  step_code VARCHAR(64) NOT NULL,
  capability VARCHAR(50) NULL,
  model_id BIGINT UNSIGNED NULL,
  provider_endpoint_id BIGINT UNSIGNED NULL,
  model_snapshot JSON NULL,
  pricing_snapshot JSON NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  input_data JSON NULL,
  output_data JSON NULL,
  provider_task_id VARCHAR(191) NULL,
  retry_count INT NOT NULL DEFAULT 0,
  max_retries INT NOT NULL DEFAULT 3,
  estimated_points BIGINT NOT NULL DEFAULT 0,
  consumed_points BIGINT NOT NULL DEFAULT 0,
  started_at DATETIME NULL,
  finished_at DATETIME NULL,
  error_code VARCHAR(100) NULL,
  error_message TEXT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_task_step_no (task_id, step_no),
  KEY idx_step_schedule (status, model_id, created_at),
  KEY idx_step_provider_task (provider_task_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS task_step_assets (
  id BIGINT UNSIGNED PRIMARY KEY,
  task_step_id BIGINT UNSIGNED NOT NULL,
  asset_id BIGINT UNSIGNED NOT NULL,
  role VARCHAR(64) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  UNIQUE KEY uk_step_asset_role (task_step_id, asset_id, role),
  KEY idx_step_asset (task_step_id, role, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS task_events (
  id BIGINT UNSIGNED PRIMARY KEY,
  task_id BIGINT UNSIGNED NOT NULL,
  task_step_id BIGINT UNSIGNED NULL,
  event_type VARCHAR(64) NOT NULL,
  event_source VARCHAR(32) NOT NULL,
  event_id VARCHAR(64) NOT NULL,
  payload JSON NULL,
  created_at DATETIME NOT NULL,
  UNIQUE KEY uk_task_event_id (event_id),
  KEY idx_task_events (task_id, created_at),
  KEY idx_task_step_events (task_step_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS provider_call_logs (
  id BIGINT UNSIGNED PRIMARY KEY,
  task_step_id BIGINT UNSIGNED NOT NULL,
  provider_endpoint_id BIGINT UNSIGNED NULL,
  provider VARCHAR(32) NOT NULL,
  operation VARCHAR(64) NOT NULL,
  request_id VARCHAR(191) NULL,
  provider_task_id VARCHAR(191) NULL,
  attempt_no INT NOT NULL DEFAULT 1,
  status VARCHAR(32) NOT NULL,
  request_summary JSON NULL,
  response_summary JSON NULL,
  http_status SMALLINT NULL,
  latency_ms INT UNSIGNED NULL,
  error_code VARCHAR(100) NULL,
  error_message TEXT NULL,
  created_at DATETIME NOT NULL,
  KEY idx_provider_call_step (task_step_id, created_at),
  KEY idx_provider_call_task (provider_task_id),
  KEY idx_provider_call_status (provider, status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 6. Works
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS works (
  id BIGINT UNSIGNED PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  task_id BIGINT UNSIGNED NOT NULL,
  work_type VARCHAR(32) NOT NULL,
  title VARCHAR(255) NOT NULL,
  cover_asset_id BIGINT UNSIGNED NULL,
  final_asset_id BIGINT UNSIGNED NULL,
  visibility VARCHAR(32) NOT NULL DEFAULT 'private',
  status VARCHAR(32) NOT NULL DEFAULT 'ready',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  KEY idx_work_user_created (user_id, created_at),
  KEY idx_work_user_status (user_id, status, created_at),
  KEY idx_work_explore (visibility, status, created_at),
  KEY idx_work_task (task_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS work_assets (
  id BIGINT UNSIGNED PRIMARY KEY,
  work_id BIGINT UNSIGNED NOT NULL,
  asset_id BIGINT UNSIGNED NOT NULL,
  asset_role VARCHAR(50) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  KEY idx_work_assets (work_id, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 7. Infrastructure
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS outbox_events (
  id BIGINT UNSIGNED PRIMARY KEY,
  event_id VARCHAR(64) NOT NULL,
  aggregate_type VARCHAR(64) NOT NULL,
  aggregate_id VARCHAR(64) NOT NULL,
  topic VARCHAR(128) NOT NULL,
  message_key VARCHAR(128) NOT NULL,
  payload JSON NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  retry_count INT NOT NULL DEFAULT 0,
  available_at DATETIME NOT NULL,
  published_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_outbox_event_id (event_id),
  KEY idx_outbox_pending (status, available_at, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS consumed_events (
  id BIGINT UNSIGNED PRIMARY KEY,
  consumer_name VARCHAR(100) NOT NULL,
  event_id VARCHAR(64) NOT NULL,
  topic VARCHAR(128) NOT NULL,
  processed_at DATETIME NOT NULL,
  UNIQUE KEY uk_consumed_event (consumer_name, event_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;

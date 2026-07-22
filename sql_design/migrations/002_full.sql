-- ShopAgent Full Migration (002)
-- Extends 001_mvp.sql → v2 full schema + task-book extras
-- MySQL 5.7+ / utf8mb4 / InnoDB / no FK (app-layer consistency)

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ---------------------------------------------------------------------------
-- 1. users extensions (public_id, share_program)
-- ---------------------------------------------------------------------------

ALTER TABLE users
  ADD COLUMN public_id VARCHAR(32) NULL AFTER id,
  ADD COLUMN share_program_enabled TINYINT NOT NULL DEFAULT 0 AFTER inviter_user_id;

UPDATE users SET public_id = CONCAT('usr_', id) WHERE public_id IS NULL;

ALTER TABLE users
  MODIFY COLUMN public_id VARCHAR(32) NOT NULL,
  ADD UNIQUE KEY uk_users_public_id (public_id);

-- ---------------------------------------------------------------------------
-- 2. works soft delete (FR-08)
-- ---------------------------------------------------------------------------

ALTER TABLE works
  ADD COLUMN deleted_at DATETIME NULL AFTER status;

-- ---------------------------------------------------------------------------
-- 3. Admin (V1: super_admin only, no RBAC tables)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS admin_users (
  id BIGINT UNSIGNED PRIMARY KEY,
  email VARCHAR(191) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(100) NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'super_admin',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_admin_users_email (email),
  KEY idx_admin_users_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 4. Quotes & credit reservations
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS quotes (
  id BIGINT UNSIGNED PRIMARY KEY,
  quote_no VARCHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  feature_id BIGINT UNSIGNED NOT NULL,
  model_id BIGINT UNSIGNED NULL,
  feature_code VARCHAR(64) NOT NULL,
  model_code VARCHAR(100) NOT NULL,
  input_hash CHAR(64) NOT NULL,
  input_snapshot JSON NOT NULL,
  pricing_snapshot JSON NOT NULL,
  estimated_points BIGINT NOT NULL,
  breakdown JSON NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  used_by_task_id BIGINT UNSIGNED NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL,
  UNIQUE KEY uk_quotes_quote_no (quote_no),
  KEY idx_quotes_user_status (user_id, status, expires_at),
  KEY idx_quotes_expires (expires_at, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS credit_reservations (
  id BIGINT UNSIGNED PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  task_id BIGINT UNSIGNED NOT NULL,
  quote_id BIGINT UNSIGNED NULL,
  reserved_points BIGINT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'frozen',
  idempotency_key VARCHAR(128) NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_credit_res_task (task_id),
  UNIQUE KEY uk_credit_res_idempotency (user_id, idempotency_key),
  KEY idx_credit_res_user_status (user_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 5. Distributor / affiliate
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS distributor_profiles (
  user_id BIGINT UNSIGNED PRIMARY KEY,
  status VARCHAR(32) NOT NULL DEFAULT 'disabled',
  commission_rate DECIMAL(8,4) NOT NULL DEFAULT 0.0000,
  total_commission DECIMAL(14,2) NOT NULL DEFAULT 0,
  available_commission DECIMAL(14,2) NOT NULL DEFAULT 0,
  withdrawn_commission DECIMAL(14,2) NOT NULL DEFAULT 0,
  enabled_at DATETIME NULL,
  updated_at DATETIME NOT NULL,
  KEY idx_distributor_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS commission_records (
  id BIGINT UNSIGNED PRIMARY KEY,
  distributor_user_id BIGINT UNSIGNED NOT NULL,
  source_user_id BIGINT UNSIGNED NOT NULL,
  payment_order_id BIGINT UNSIGNED NOT NULL,
  commission_rate DECIMAL(8,4) NOT NULL,
  commission_amount DECIMAL(14,2) NOT NULL,
  currency VARCHAR(10) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  available_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_commission_order (distributor_user_id, payment_order_id),
  KEY idx_commission_distributor (distributor_user_id, status),
  KEY idx_commission_order (payment_order_id),
  KEY idx_commission_source (source_user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id BIGINT UNSIGNED PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  currency VARCHAR(10) NOT NULL,
  payout_method VARCHAR(32) NOT NULL,
  payout_account JSON NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  paid_at DATETIME NULL,
  remark VARCHAR(500) NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  KEY idx_withdrawal_user_status (user_id, status),
  KEY idx_withdrawal_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS withdrawal_commission_items (
  id BIGINT UNSIGNED PRIMARY KEY,
  withdrawal_request_id BIGINT UNSIGNED NOT NULL,
  commission_record_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  created_at DATETIME NOT NULL,
  UNIQUE KEY uk_withdrawal_commission (withdrawal_request_id, commission_record_id),
  UNIQUE KEY uk_commission_withdrawal (commission_record_id),
  KEY idx_withdrawal_item_request (withdrawal_request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 6. Payment packages & orders
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS point_packages (
  id BIGINT UNSIGNED PRIMARY KEY,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(100) NOT NULL,
  points BIGINT NOT NULL,
  bonus_points BIGINT NOT NULL DEFAULT 0,
  price DECIMAL(14,2) NOT NULL,
  currency VARCHAR(10) NOT NULL,
  region_type VARCHAR(20) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_point_package_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payment_orders (
  id BIGINT UNSIGNED PRIMARY KEY,
  order_no VARCHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  point_package_id BIGINT UNSIGNED NULL,
  amount DECIMAL(14,2) NOT NULL,
  currency VARCHAR(10) NOT NULL,
  points BIGINT NOT NULL,
  package_snapshot JSON NOT NULL,
  payment_channel VARCHAR(32) NOT NULL,
  payment_method VARCHAR(32) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  third_party_order_no VARCHAR(191) NULL,
  paid_amount DECIMAL(14,2) NULL,
  paid_currency VARCHAR(10) NULL,
  exchange_rate DECIMAL(18,8) NULL,
  refunded_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  paid_at DATETIME NULL,
  expired_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_payment_order_no (order_no),
  UNIQUE KEY uk_payment_third_order (payment_channel, third_party_order_no),
  KEY idx_payment_user_status (user_id, status),
  KEY idx_payment_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payment_callback_logs (
  id BIGINT UNSIGNED PRIMARY KEY,
  payment_order_id BIGINT UNSIGNED NULL,
  payment_channel VARCHAR(32) NOT NULL,
  event_id VARCHAR(191) NOT NULL,
  payload JSON NOT NULL,
  verify_status VARCHAR(32) NOT NULL,
  processed_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  UNIQUE KEY uk_callback_event (payment_channel, event_id),
  KEY idx_callback_order (payment_order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 7. Model routing & endpoints
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS providers (
  id BIGINT UNSIGNED PRIMARY KEY,
  provider_code VARCHAR(64) NOT NULL,
  display_name VARCHAR(100) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  config JSON NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_providers_code (provider_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS provider_accounts (
  id BIGINT UNSIGNED PRIMARY KEY,
  provider_id BIGINT UNSIGNED NOT NULL,
  account_name VARCHAR(100) NOT NULL,
  credential_ref VARCHAR(191) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  qps_limit INT NULL,
  config JSON NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  KEY idx_provider_accounts (provider_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS model_concurrency_configs (
  model_id BIGINT UNSIGNED PRIMARY KEY,
  max_concurrency INT NOT NULL DEFAULT 1,
  queue_enabled TINYINT NOT NULL DEFAULT 1,
  priority INT NOT NULL DEFAULT 100,
  updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS provider_endpoints (
  id BIGINT UNSIGNED PRIMARY KEY,
  provider_id BIGINT UNSIGNED NULL,
  provider_account_id BIGINT UNSIGNED NULL,
  provider VARCHAR(32) NOT NULL,
  endpoint_name VARCHAR(100) NOT NULL,
  base_url VARCHAR(500) NOT NULL,
  credential_ref VARCHAR(191) NOT NULL,
  weight INT NOT NULL DEFAULT 100,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  fail_count INT NOT NULL DEFAULT 0,
  last_failed_at DATETIME NULL,
  reset_at DATETIME NULL,
  config JSON NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_provider_endpoint (provider, endpoint_name),
  KEY idx_endpoint_select (provider, status, weight)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS route_groups (
  id BIGINT UNSIGNED PRIMARY KEY,
  group_code VARCHAR(64) NOT NULL,
  display_name VARCHAR(100) NOT NULL,
  capability VARCHAR(50) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  config JSON NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_route_groups_code (group_code),
  KEY idx_route_groups_cap (capability, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS route_members (
  id BIGINT UNSIGNED PRIMARY KEY,
  route_group_id BIGINT UNSIGNED NOT NULL,
  model_id BIGINT UNSIGNED NOT NULL,
  provider_endpoint_id BIGINT UNSIGNED NULL,
  weight INT NOT NULL DEFAULT 100,
  priority INT NOT NULL DEFAULT 100,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_route_member (route_group_id, model_id, provider_endpoint_id),
  KEY idx_route_members_group (route_group_id, status, priority)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS endpoint_health_events (
  id BIGINT UNSIGNED PRIMARY KEY,
  provider_endpoint_id BIGINT UNSIGNED NOT NULL,
  event_type VARCHAR(32) NOT NULL,
  latency_ms INT UNSIGNED NULL,
  error_code VARCHAR(100) NULL,
  detail JSON NULL,
  created_at DATETIME NOT NULL,
  KEY idx_endpoint_health (provider_endpoint_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS feature_model_mappings (
  id BIGINT UNSIGNED PRIMARY KEY,
  feature_id BIGINT UNSIGNED NOT NULL,
  model_id BIGINT UNSIGNED NOT NULL,
  stage_code VARCHAR(64) NOT NULL,
  is_selectable TINYINT NOT NULL DEFAULT 0,
  is_default TINYINT NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  constraints JSON NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_feature_stage_model (feature_id, stage_code, model_id),
  KEY idx_feature_stage (feature_id, stage_code, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 8. Workflow & prompts
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS workflow_templates (
  id BIGINT UNSIGNED PRIMARY KEY,
  template_code VARCHAR(64) NOT NULL,
  feature_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_workflow_template_code (template_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS workflow_versions (
  id BIGINT UNSIGNED PRIMARY KEY,
  workflow_template_id BIGINT UNSIGNED NOT NULL,
  version_no INT NOT NULL,
  definition JSON NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL,
  UNIQUE KEY uk_workflow_version (workflow_template_id, version_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS prompt_templates (
  id BIGINT UNSIGNED PRIMARY KEY,
  template_code VARCHAR(100) NOT NULL,
  name VARCHAR(100) NOT NULL,
  feature_id BIGINT UNSIGNED NULL,
  stage_code VARCHAR(64) NULL,
  model_id BIGINT UNSIGNED NULL,
  language VARCHAR(10) NOT NULL DEFAULT 'zh-CN',
  content LONGTEXT NOT NULL,
  version INT NOT NULL DEFAULT 1,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_prompt_code_version (template_code, version),
  KEY idx_prompt_match (feature_id, stage_code, model_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 9. Notifications, stats, audit, config
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS user_notifications (
  id BIGINT UNSIGNED PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  notification_type VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  content TEXT NULL,
  related_type VARCHAR(64) NULL,
  related_id BIGINT UNSIGNED NULL,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  KEY idx_notification_user_read (user_id, read_at, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notification_logs (
  id BIGINT UNSIGNED PRIMARY KEY,
  channel VARCHAR(32) NOT NULL,
  recipient VARCHAR(191) NOT NULL,
  template_code VARCHAR(64) NULL,
  payload JSON NULL,
  status VARCHAR(32) NOT NULL,
  error_message VARCHAR(500) NULL,
  sent_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  KEY idx_notification_logs_recipient (recipient, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS feature_usage_daily (
  stat_date DATE NOT NULL,
  feature_id BIGINT UNSIGNED NOT NULL,
  request_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  success_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  failed_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  consumed_points BIGINT NOT NULL DEFAULT 0,
  generated_seconds BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (stat_date, feature_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS feature_model_usage_daily (
  stat_date DATE NOT NULL,
  feature_id BIGINT UNSIGNED NOT NULL,
  model_id BIGINT UNSIGNED NOT NULL,
  request_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  success_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  failed_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  consumed_points BIGINT NOT NULL DEFAULT 0,
  generated_seconds BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (stat_date, feature_id, model_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED PRIMARY KEY,
  admin_user_id BIGINT UNSIGNED NOT NULL,
  module VARCHAR(64) NOT NULL,
  action VARCHAR(64) NOT NULL,
  target_type VARCHAR(64) NULL,
  target_id BIGINT UNSIGNED NULL,
  reason VARCHAR(500) NULL,
  before_data JSON NULL,
  after_data JSON NULL,
  ip VARCHAR(64) NULL,
  created_at DATETIME NOT NULL,
  KEY idx_audit_logs_target (target_type, target_id),
  KEY idx_audit_logs_created (created_at),
  KEY idx_audit_logs_admin (admin_user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS system_configs (
  id BIGINT UNSIGNED PRIMARY KEY,
  config_key VARCHAR(100) NOT NULL,
  config_value JSON NOT NULL,
  description VARCHAR(255) NULL,
  updated_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uk_system_configs_key (config_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(32) PRIMARY KEY,
  applied_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO schema_migrations (version, applied_at)
VALUES ('002_full', NOW())
ON DUPLICATE KEY UPDATE applied_at = VALUES(applied_at);

SET FOREIGN_KEY_CHECKS = 1;

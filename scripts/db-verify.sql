SELECT version FROM schema_migrations;
SELECT COUNT(*) AS tables_cnt FROM information_schema.tables WHERE table_schema = 'shopagent';
SELECT public_id, email, share_program_enabled FROM users;
SELECT COUNT(*) AS features FROM ai_features;
SELECT quote_no, estimated_points FROM quotes LIMIT 1;

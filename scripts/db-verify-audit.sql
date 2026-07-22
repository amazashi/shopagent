SELECT action, module, reason, admin_user_id
FROM audit_logs
WHERE module = 'admin_auth'
ORDER BY created_at DESC
LIMIT 5;

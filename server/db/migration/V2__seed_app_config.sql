-- V2: 运行期可调参数（不是密钥，可以进仓库）
INSERT INTO app_config (config_key, config_value) VALUES
    ('min_supported_version', '0.1.0'),
    ('context_default_budget', '32768'),
    ('context_soft_ratio', '0.55'),
    ('context_hard_ratio', '0.75'),
    ('context_emergency_ratio', '0.90'),
    ('context_min_recent_turns', '6'),
    ('backup_daily_enabled', 'true'),
    ('backup_full_weekday', '7'),
    ('email_code_ttl_seconds', '600'),
    ('email_code_max_attempts', '5')
ON DUPLICATE KEY UPDATE config_value = VALUES(config_value);

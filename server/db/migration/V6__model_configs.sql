-- V6: 用户可保存多套模型配置并选择当前使用的一套（密钥仍加密存储）

ALTER TABLE user_api_keys
    ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 0 AFTER disabled,
    ADD COLUMN context_length INT UNSIGNED NULL AFTER model;

CREATE INDEX idx_keys_active ON user_api_keys (user_id, is_active);

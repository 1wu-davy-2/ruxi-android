-- V3: 用户 API Key 云端托管 + 会话角色名（同步时角色卡仍只在本机）

ALTER TABLE conversations
    ADD COLUMN role_name VARCHAR(64) NULL AFTER role_card_id;

CREATE TABLE user_api_keys (
    id             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    provider       VARCHAR(32) NOT NULL,
    base_url       VARCHAR(255) NOT NULL,
    model          VARCHAR(64) NOT NULL,
    api_key_cipher TEXT NOT NULL,
    key_hint       VARCHAR(32) NOT NULL,
    disabled       TINYINT(1) NOT NULL DEFAULT 0,
    created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_keys_user_provider (user_id, provider),
    KEY idx_keys_user (user_id),
    CONSTRAINT fk_keys_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

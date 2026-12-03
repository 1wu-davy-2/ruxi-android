-- V1: 入戏 · 云端库初始结构
-- 目标：MariaDB 11.4+ / InnoDB / utf8mb4
-- 说明：N6 已确认消息正文明文存储，管理员可审查与封号；传输层由 TLS 保护。

SET NAMES utf8mb4;
SET time_zone = '+00:00';

ALTER DATABASE `ruxi` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 管理端
-- ---------------------------------------------------------------------------

CREATE TABLE admins (
    id                   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    username             VARCHAR(32) NOT NULL,
    password_hash        VARCHAR(255) NOT NULL,
    role                 ENUM('SUPER_ADMIN','ADMIN','REVIEWER') NOT NULL DEFAULT 'ADMIN',
    status               ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
    must_change_password TINYINT(1) NOT NULL DEFAULT 1,
    last_login_at        DATETIME(3) NULL,
    created_at           DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at           DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_admins_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE admin_refresh_tokens (
    id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    admin_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    revoked_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_art_hash (token_hash),
    KEY idx_art_admin (admin_id, expires_at),
    CONSTRAINT fk_art_admin FOREIGN KEY (admin_id) REFERENCES admins (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE admin_audit_logs (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    admin_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    action      VARCHAR(64) NOT NULL,
    target_type VARCHAR(32) NULL,
    target_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    detail      JSON NULL,
    request_ip  VARCHAR(45) NULL,
    created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_aal_admin_time (admin_id, created_at),
    KEY idx_aal_target (target_type, target_id),
    CONSTRAINT fk_aal_admin FOREIGN KEY (admin_id) REFERENCES admins (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 账号
-- ---------------------------------------------------------------------------

CREATE TABLE users (
    id                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    username          VARCHAR(32) NOT NULL,
    phone             VARCHAR(32) NOT NULL,
    email             VARCHAR(190) NOT NULL,
    gender            ENUM('MALE','FEMALE','OTHER') NOT NULL,
    birth_date        DATE NOT NULL,
    email_verified_at DATETIME(3) NULL,
    phone_verified_at DATETIME(3) NULL,
    status            ENUM('ACTIVE','BANNED','DELETED') NOT NULL DEFAULT 'ACTIVE',
    ban_reason        VARCHAR(255) NULL,
    banned_at         DATETIME(3) NULL,
    banned_by         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    created_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_users_username (username),
    UNIQUE KEY uk_users_email (email),
    KEY idx_users_phone (phone),
    KEY idx_users_status (status),
    CONSTRAINT fk_users_banned_by FOREIGN KEY (banned_by) REFERENCES admins (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- 18+ 校验由服务端在发码前执行；DATE 类型无法用 CHECK 表达「相对今天」的约束。

CREATE TABLE devices (
    id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name         VARCHAR(64) NULL,
    platform     VARCHAR(32) NULL,
    push_cursor  BIGINT UNSIGNED NOT NULL DEFAULT 0,
    last_seen_at DATETIME(3) NULL,
    created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_devices_user (user_id),
    CONSTRAINT fk_devices_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE refresh_tokens (
    id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    device_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    revoked_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_rt_hash (token_hash),
    KEY idx_rt_user (user_id, expires_at),
    CONSTRAINT fk_rt_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_rt_device FOREIGN KEY (device_id) REFERENCES devices (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE verification_codes (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    email       VARCHAR(190) NOT NULL,
    purpose     ENUM('REGISTER','LOGIN') NOT NULL,
    code_hash   CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at  DATETIME(3) NOT NULL,
    attempts    TINYINT UNSIGNED NOT NULL DEFAULT 0,
    consumed_at DATETIME(3) NULL,
    request_ip  VARCHAR(45) NULL,
    created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_vc_email (email, purpose, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 内容：角色卡 / 场景卡 / 世界书
-- ---------------------------------------------------------------------------

CREATE TABLE role_cards (
    id                        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id                   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name                      VARCHAR(64) NOT NULL,
    tagline                   VARCHAR(128) NULL,
    description               TEXT NULL,
    personality               TEXT NULL,
    speech_style              TEXT NULL,
    boundaries                TEXT NULL,
    safeword                  VARCHAR(64) NULL,
    mes_example               MEDIUMTEXT NULL,
    system_prompt             TEXT NULL,
    post_history_instructions TEXT NULL,
    extensions                JSON NULL,
    version                   INT UNSIGNED NOT NULL DEFAULT 1,
    created_at                DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at                DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    deleted_at                DATETIME(3) NULL,
    PRIMARY KEY (id),
    KEY idx_rc_user_updated (user_id, updated_at),
    CONSTRAINT fk_rc_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE scene_cards (
    id                 CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id            CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    role_card_id       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    title              VARCHAR(128) NOT NULL,
    setting            TEXT NULL,
    relationship_state TEXT NULL,
    sort_order         INT NOT NULL DEFAULT 0,
    created_at         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    deleted_at         DATETIME(3) NULL,
    PRIMARY KEY (id),
    KEY idx_sc_role (role_card_id, sort_order),
    KEY idx_sc_user_updated (user_id, updated_at),
    CONSTRAINT fk_sc_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_sc_role FOREIGN KEY (role_card_id) REFERENCES role_cards (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE world_entries (
    id                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    role_card_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    keywords          JSON NOT NULL,
    secondary_keys    JSON NULL,
    content           TEXT NOT NULL,
    is_constant       TINYINT(1) NOT NULL DEFAULT 0,
    insertion_order   INT NOT NULL DEFAULT 100,
    token_budget      INT UNSIGNED NULL,
    enabled           TINYINT(1) NOT NULL DEFAULT 1,
    created_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    deleted_at        DATETIME(3) NULL,
    PRIMARY KEY (id),
    KEY idx_we_role (role_card_id, enabled, insertion_order),
    CONSTRAINT fk_we_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_we_role FOREIGN KEY (role_card_id) REFERENCES role_cards (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 对话
-- ---------------------------------------------------------------------------

CREATE TABLE conversations (
    id            CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    role_card_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    scene_card_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    title         VARCHAR(128) NULL,
    model         VARCHAR(64) NULL,
    created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    deleted_at    DATETIME(3) NULL,
    PRIMARY KEY (id),
    KEY idx_conv_user_updated (user_id, updated_at),
    CONSTRAINT fk_conv_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_conv_role FOREIGN KEY (role_card_id) REFERENCES role_cards (id) ON DELETE SET NULL,
    CONSTRAINT fk_conv_scene FOREIGN KEY (scene_card_id) REFERENCES scene_cards (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE messages (
    id                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    conversation_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    author_role       ENUM('USER','ASSISTANT','SYSTEM') NOT NULL,
    content           MEDIUMTEXT NOT NULL,
    content_type      VARCHAR(32) NOT NULL DEFAULT 'text/plain',
    token_count       INT UNSIGNED NULL,
    client_created_at DATETIME(3) NULL,
    created_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    deleted_at        DATETIME(3) NULL,
    PRIMARY KEY (id),
    KEY idx_msg_conv_created (conversation_id, created_at),
    KEY idx_msg_user_updated (user_id, updated_at),
    CONSTRAINT fk_msg_conv FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
    CONSTRAINT fk_msg_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE conversation_summaries (
    id                     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    conversation_id        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    covers_up_to_message_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    content                TEXT NOT NULL,
    facts_json             JSON NULL,
    token_count            INT UNSIGNED NULL,
    prompt_version         VARCHAR(32) NULL,
    superseded_by          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    created_at             DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_cs_conv_created (conversation_id, created_at),
    CONSTRAINT fk_cs_conv FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
    CONSTRAINT fk_cs_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE memory_facts (
    id                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    conversation_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    fact_type         ENUM('RELATIONSHIP','PROMISE','BOUNDARY','PREFERENCE','OTHER') NOT NULL,
    content           VARCHAR(500) NOT NULL,
    confidence        DECIMAL(3,2) NULL,
    source_message_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    pinned            TINYINT(1) NOT NULL DEFAULT 0,
    created_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    deleted_at        DATETIME(3) NULL,
    PRIMARY KEY (id),
    KEY idx_mf_conv (conversation_id, created_at),
    CONSTRAINT fk_mf_conv FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
    CONSTRAINT fk_mf_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 同步与配置
-- ---------------------------------------------------------------------------

CREATE TABLE change_log (
    seq         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    entity_type ENUM('CONVERSATION','MESSAGE','ROLE_CARD','SCENE_CARD','WORLD_ENTRY','SUMMARY','MEMORY_FACT') NOT NULL,
    entity_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    op          ENUM('UPSERT','DELETE') NOT NULL,
    updated_at  DATETIME(3) NOT NULL,
    PRIMARY KEY (seq),
    KEY idx_cl_user_seq (user_id, seq),
    KEY idx_cl_entity (entity_type, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE app_config (
    config_key   VARCHAR(64) NOT NULL,
    config_value TEXT NULL,
    updated_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (config_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

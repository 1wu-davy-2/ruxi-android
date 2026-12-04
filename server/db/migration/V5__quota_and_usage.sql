-- V5: 会员额度 + 聊天次数扣减 + 长期令牌
-- 目标：MariaDB 11.4+

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- 用户额度：FREE 默认每月 30 次，管理员可在后台调整。
-- quota_reset_at 为空或已过期时，下次扣减会先清零并顺延 30 天。
ALTER TABLE users
    ADD COLUMN plan           VARCHAR(16) NOT NULL DEFAULT 'FREE' AFTER status,
    ADD COLUMN quota_total    INT NOT NULL DEFAULT 30 AFTER plan,
    ADD COLUMN quota_used     INT NOT NULL DEFAULT 0 AFTER quota_total,
    ADD COLUMN quota_reset_at DATETIME(3) NULL AFTER quota_used;

-- 扣减流水：idempotency_key 保证同一笔聊天请求重试不会重复扣次数。
CREATE TABLE usage_events (
    id              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    idempotency_key VARCHAR(80) NOT NULL,
    kind            VARCHAR(32) NOT NULL DEFAULT 'CHAT',
    conversation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    amount          INT NOT NULL DEFAULT 1,
    created_at      DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_usage_idem (user_id, idempotency_key),
    KEY idx_usage_user_time (user_id, created_at),
    CONSTRAINT fk_usage_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

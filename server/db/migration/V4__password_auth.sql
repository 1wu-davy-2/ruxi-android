-- V4: 密码登录 / 找回密码 / 旧账号首次设密码
-- 目标：MariaDB 11.4+
-- 注意：本迁移可重复执行前请先确认 V1-V3 已完成。

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- 用户新增密码字段与登录失败锁定字段。
-- 旧账号 password_hash 为 NULL：可用验证码登录后强制设置密码。
-- 旧账号 adult_confirmed 默认 1：历史注册已在服务端校验过 18+。
ALTER TABLE users
    ADD COLUMN password_hash   VARCHAR(255) NULL AFTER email_verified_at,
    ADD COLUMN adult_confirmed TINYINT(1) NOT NULL DEFAULT 1 AFTER birth_date,
    ADD COLUMN failed_attempts INT NOT NULL DEFAULT 0,
    ADD COLUMN locked_until    DATETIME(3) NULL;

-- 新版注册只做「是否成年」确认，不强制填写生日，因此放宽为可空。
ALTER TABLE users
    MODIFY COLUMN birth_date DATE NULL;

-- 找回密码使用独立的 RESET 用途，避免与登录/注册验证码互相消费。
ALTER TABLE verification_codes
    MODIFY COLUMN purpose ENUM('REGISTER','LOGIN','RESET') NOT NULL;

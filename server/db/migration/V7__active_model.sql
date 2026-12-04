-- V7: 当前使用的模型选择同步到云端（官方模型或用户配置 id）

ALTER TABLE users
    ADD COLUMN active_model_id VARCHAR(64) NOT NULL DEFAULT '' AFTER quota_reset_at;

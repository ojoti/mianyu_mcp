<?php

if (!function_exists('mianyu_mcp_db_prefix')) {
    require_once __DIR__ . '/common.php';
}

$prefix = mianyu_mcp_db_prefix();

return [
    "CREATE TABLE IF NOT EXISTS `{$prefix}addon_mianyu_mcp_token` (
        `id` int(11) NOT NULL AUTO_INCREMENT,
        `admin_id` int(11) NOT NULL DEFAULT 0,
        `name` varchar(100) NOT NULL DEFAULT '',
        `token_prefix` varchar(16) NOT NULL DEFAULT '',
        `token_hash` char(64) NOT NULL DEFAULT '',
        `expire_time` int(11) NOT NULL DEFAULT 0,
        `status` tinyint(1) NOT NULL DEFAULT 1,
        `last_exchange_time` int(11) NOT NULL DEFAULT 0,
        `last_exchange_ip` varchar(64) NOT NULL DEFAULT '',
        `last_jti` varchar(32) NOT NULL DEFAULT '',
        `create_time` int(11) NOT NULL DEFAULT 0,
        `update_time` int(11) NOT NULL DEFAULT 0,
        PRIMARY KEY (`id`),
        UNIQUE KEY `uk_token_hash` (`token_hash`),
        KEY `idx_admin_id` (`admin_id`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='MCP 接入令牌'",
    "CREATE TABLE IF NOT EXISTS `{$prefix}addon_mianyu_mcp_exchange_log` (
        `id` int(11) NOT NULL AUTO_INCREMENT,
        `token_id` int(11) NOT NULL DEFAULT 0,
        `admin_id` int(11) NOT NULL DEFAULT 0,
        `ip` varchar(64) NOT NULL DEFAULT '',
        `user_agent` varchar(255) NOT NULL DEFAULT '',
        `result` tinyint(1) NOT NULL DEFAULT 0,
        `msg` varchar(255) NOT NULL DEFAULT '',
        `create_time` int(11) NOT NULL DEFAULT 0,
        PRIMARY KEY (`id`),
        KEY `idx_token_id` (`token_id`),
        KEY `idx_create_time` (`create_time`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='MCP 令牌换发审计'",
];

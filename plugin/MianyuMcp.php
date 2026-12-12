<?php

namespace addon\mianyu_mcp;

use app\common\lib\Plugin;
use think\facade\Db;

require_once __DIR__ . '/common.php';

/**
 * @title MCP 接入插件
 * @desc 管理员 MCP 令牌换发与工单上下文聚合，不修改系统文件
 * @author 免域云
 * @version v1.0.0
 */
class MianyuMcp extends Plugin
{
    public $noNav = true;

    public $info = [
        'name'        => 'MianyuMcp',
        'title'       => 'MCP 接入',
        'description' => '为 AI 客户端提供 IDCSMART 接入能力：管理员 MCP 令牌换发、工单上下文聚合',
        'author'      => '免域云',
        'version'     => '1.0.0',
    ];

    /**
     * @title 插件安装
     * @desc 创建本插件数据表，可重复执行
     * @author 免域云
     * @version v1.0.0
     * @return bool
     */
    public function install()
    {
        return $this->ensureTables();
    }

    /**
     * @title 插件卸载
     * @desc 仅删除本插件数据表
     * @author 免域云
     * @version v1.0.0
     * @return bool
     */
    public function uninstall()
    {
        Db::execute('DROP TABLE IF EXISTS `' . mianyu_mcp_table('token') . '`');
        Db::execute('DROP TABLE IF EXISTS `' . mianyu_mcp_table('exchange_log') . '`');
        return true;
    }

    /**
     * @title 插件升级
     * @desc 幂等补齐数据表
     * @author 免域云
     * @version v1.0.0
     * @return bool
     */
    public function upgrade()
    {
        return $this->ensureTables();
    }

    private function ensureTables()
    {
        $statements = require __DIR__ . '/install.sql.php';
        foreach ($statements as $statement) {
            Db::execute($statement);
        }
        // v1.0.1 兼容升级：幂等补 last_jti 列（旧库无此列）
        $this->ensureColumn('token', 'last_jti', "`last_jti` varchar(32) NOT NULL DEFAULT ''");
        return true;
    }

    private function ensureColumn($table, $column, $definition)
    {
        try {
            Db::execute("ALTER TABLE `" . mianyu_mcp_table($table) . "` ADD COLUMN " . $definition);
        } catch (\Throwable $e) {
            // 列已存在或表不存在：幂等忽略，不阻断安装/升级
        }
    }
}

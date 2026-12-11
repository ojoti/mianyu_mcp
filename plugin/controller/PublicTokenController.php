<?php

namespace addon\mianyu_mcp\controller;

use app\event\controller\PluginBaseController;
use addon\mianyu_mcp\logic\TokenLogic;

require_once dirname(__DIR__) . '/common.php';

/**
 * @title MCP 令牌换发（公开组）
 * @desc 不继承 PluginAdminBaseController，避免管理员 JWT 鸡生蛋问题
 * @author 免域云
 * @version v1.0.0
 */
class PublicTokenController extends PluginBaseController
{
    /**
     * @title 换发管理员 JWT
     * @desc POST /admin/v1/mianyu_mcp/token/exchange，body {token}
     * @author 免域云
     * @version v1.0.0
     * @return \think\response\Json
     */
    public function exchange()
    {
        $token = (string) ($this->request->param('token') ?? '');
        $ip = function_exists('get_client_ip') ? get_client_ip() : (string) $this->request->ip();
        $ua = (string) $this->request->header('user-agent', '');

        $logic = new TokenLogic();
        return json($logic->exchange($token, $ip, $ua));
    }
}

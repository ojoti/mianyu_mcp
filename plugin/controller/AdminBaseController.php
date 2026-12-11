<?php

namespace addon\mianyu_mcp\controller;

use app\event\controller\PluginAdminBaseController;

require_once dirname(__DIR__) . '/common.php';

/**
 * @title 插件后台控制器基类
 * @desc 统一 JSON 参数合并与响应格式
 * @author 免域云
 * @version v1.0.0
 */
abstract class AdminBaseController extends PluginAdminBaseController
{
    protected function params()
    {
        $param = $this->request->param();
        if (!is_array($param)) {
            $param = [];
        }
        $raw = $this->request->getContent();
        if ($raw !== null && $raw !== '') {
            $json = json_decode($raw, true);
            if (is_array($json)) {
                $param = array_merge($json, $param);
            }
        }
        return $param;
    }

    protected function ok($data = [], $msg = null)
    {
        return json([
            'status' => 200,
            'msg'    => $msg !== null ? $msg : mianyu_mcp_lang('success_message'),
            'data'   => $data,
        ]);
    }

    protected function fail($msg, $data = [])
    {
        return json(['status' => 400, 'msg' => (string) $msg, 'data' => $data]);
    }
}

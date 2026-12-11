<?php

namespace addon\mianyu_mcp\controller;

use addon\mianyu_mcp\logic\TicketContextLogic;

require_once dirname(__DIR__) . '/common.php';

/**
 * @title 工单上下文聚合（后台）
 * @desc 仅供 MCP 管理员工具读取，不修改任何数据
 * @author 免域云
 * @version v1.0.0
 */
class AdminTicketContextController extends AdminBaseController
{
    /**
     * @title 获取工单聚合上下文
     * @desc GET /admin/v1/mianyu_mcp/ticket/:id/context
     * @author 免域云
     * @version v1.0.0
     * @return \think\response\Json
     */
    public function context()
    {
        $param = $this->params();
        $ticketId = (int) ($param['id'] ?? 0);
        $logic = new TicketContextLogic();
        $result = $logic->context($ticketId, (int) get_admin_id(), $param);
        return json($result);
    }
}

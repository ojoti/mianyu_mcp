<?php

namespace addon\mianyu_mcp\controller;

use addon\mianyu_mcp\logic\TokenLogic;

require_once dirname(__DIR__) . '/common.php';

/**
 * @title MCP 令牌管理
 * @desc 列表、创建、启停、删除与换发审计
 * @author 免域云
 * @version v1.0.0
 */
class AdminTokenController extends AdminBaseController
{
    /**
     * @title 令牌列表
     * @desc 超管看全部，其他管理员只看自己创建的
     * @author 免域云
     * @version v1.0.0
     * @return \think\response\Json
     */
    public function tokenList()
    {
        $logic = new TokenLogic();
        return $this->ok($logic->tokenList((int) get_admin_id(), get_admin_id() == 1));
    }

    /**
     * @title 换发审计
     * @author 免域云
     * @version v1.0.0
     * @return \think\response\Json
     */
    public function tokenLog()
    {
        $param = $this->params();
        $logic = new TokenLogic();
        $adminId = (int) get_admin_id();
        return $this->ok($logic->exchangeLog((int) ($param['limit'] ?? 50), $adminId, $adminId == 1));
    }

    /**
     * @title 创建令牌
     * @desc 明文只在响应中出现一次
     * @author 免域云
     * @version v1.0.0
     * @return \think\response\Json
     */
    public function create()
    {
        $param = $this->params();
        $name = trim((string) ($param['name'] ?? ''));
        if ($name === '') {
            return $this->fail(mianyu_mcp_lang('mcp_token_name_required'));
        }
        $rawDays = $param['expire_days'] ?? 90;
        $days = is_numeric($rawDays) ? (int) $rawDays : 90;
        if (!in_array($days, [0, 30, 90, 180, 365], true)) {
            $days = 90;
        }
        $logic = new TokenLogic();
        $created = $logic->create((int) get_admin_id(), $name, $days);
        $created['admin'] = [
            'id'   => (int) get_admin_id(),
            'name' => (string) \think\facade\Db::name('admin')->where('id', (int) get_admin_id())->value('name'),
        ];
        return $this->ok($created);
    }

    /**
     * @title 启用/停用令牌
     * @author 免域云
     * @version v1.0.0
     * @return \think\response\Json
     */
    public function toggle()
    {
        $param = $this->params();
        $id = (int) ($param['id'] ?? 0);
        $status = (int) ($param['status'] ?? 0);
        $logic = new TokenLogic();
        $result = $logic->toggle($id, $status, (int) get_admin_id(), get_admin_id() == 1);
        return $result['status'] === 200 ? $this->ok([], $result['msg']) : $this->fail($result['msg']);
    }

    /**
     * @title 删除令牌
     * @author 免域云
     * @version v1.0.0
     * @return \think\response\Json
     */
    public function delete()
    {
        $param = $this->params();
        $id = (int) ($param['id'] ?? 0);
        $logic = new TokenLogic();
        $result = $logic->delete($id, (int) get_admin_id(), get_admin_id() == 1);
        return $result['status'] === 200 ? $this->ok([], $result['msg']) : $this->fail($result['msg']);
    }
}

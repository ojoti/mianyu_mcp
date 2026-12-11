<?php

namespace addon\mianyu_mcp\logic;

use think\facade\Db;

require_once dirname(__DIR__) . '/common.php';

/**
 * @title 工单上下文聚合
 * @desc 只读查询工单、客户、实例、订单、余额流水、历史工单与日志
 * @author 免域云
 * @version v1.0.0
 */
class TicketContextLogic
{
    public static function sanitizeLimits($input)
    {
        $defaults = [
            'ticket_reply_limit' => 10,
            'order_limit'        => 5,
            'host_limit'         => 10,
            'credit_limit'       => 10,
            'ticket_limit'       => 5,
            'log_limit'          => 5,
        ];
        if (!is_array($input)) {
            return $defaults;
        }
        foreach ($defaults as $key => $default) {
            $value = isset($input[$key]) ? (int) $input[$key] : $default;
            $defaults[$key] = max(1, min(50, $value));
        }
        return $defaults;
    }

    public static function stripContent($content)
    {
        $text = (string) $content;
        $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = strip_tags($text);
        $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = str_replace("\xC2\xA0", ' ', $text);
        $text = preg_replace('/\s+/u', ' ', $text);
        return trim((string) $text);
    }

    /**
     * @title 聚合工单上下文
     * @param int $ticketId 工单 ID
     * @param int $adminId 当前管理员
     * @param array $limits 条数限制
     * @return array{status:int,msg:string,data?:array}
     */
    public function context($ticketId, $adminId, $limits = [])
    {
        $limits = self::sanitizeLimits($limits);
        $ticket = Db::name('addon_idcsmart_ticket')->where('id', (int) $ticketId)->find();
        if (empty($ticket)) {
            return ['status' => 400, 'msg' => mianyu_mcp_lang('mcp_ticket_not_exist')];
        }

        if ((int) $adminId !== 1) {
            $allowAdmin = Db::name('addon_idcsmart_ticket_type_admin_link')
                ->where('ticket_type_id', (int) $ticket['ticket_type_id'])
                ->column('admin_id');
            $allowAdmin = array_map('intval', $allowAdmin);
            if (!in_array((int) $adminId, $allowAdmin, true)) {
                return ['status' => 400, 'msg' => mianyu_mcp_lang('mcp_ticket_forbidden')];
            }
        }

        $type = Db::name('addon_idcsmart_ticket_type')->where('id', (int) $ticket['ticket_type_id'])->find();
        $status = Db::name('addon_idcsmart_ticket_status')->where('id', (int) $ticket['status'])->find();

        $replies = Db::name('addon_idcsmart_ticket_reply')
            ->where('ticket_id', (int) $ticketId)
            ->order('id', 'desc')
            ->limit($limits['ticket_reply_limit'])
            ->select()
            ->toArray();
        $replies = array_reverse($replies);
        $replyList = [];
        foreach ($replies as $reply) {
            $replyList[] = [
                'id'          => (int) $reply['id'],
                'type'        => (string) $reply['type'],
                'rel_id'      => (int) ($reply['rel_id'] ?? 0),
                'content'     => self::stripContent($reply['content'] ?? ''),
                'create_time' => (int) $reply['create_time'],
            ];
        }

        $clientId = (int) $ticket['client_id'];
        $client = null;
        $hosts = [];
        $orders = [];
        $credits = [];
        $tickets = [];
        $logs = [];
        if ($clientId > 0) {
            $client = Db::name('client')
                ->where('id', $clientId)
                ->field('id,username,email,phone,credit,status,create_time,last_login_time,last_login_ip')
                ->find();

            $hosts = Db::name('host')
                ->where('client_id', $clientId)
                ->field('id,name,product_id,status,due_time,active_time,billing_cycle,create_time')
                ->order('id', 'desc')
                ->limit($limits['host_limit'])
                ->select()
                ->toArray();

            $orders = Db::name('order')
                ->where('client_id', $clientId)
                ->field('id,type,status,amount,create_time,update_time')
                ->order('id', 'desc')
                ->limit($limits['order_limit'])
                ->select()
                ->toArray();

            $credits = Db::name('client_credit')
                ->where('client_id', $clientId)
                ->field('id,type,amount,credit,notes,create_time')
                ->order('id', 'desc')
                ->limit($limits['credit_limit'])
                ->select()
                ->toArray();

            $tickets = Db::name('addon_idcsmart_ticket')
                ->where('client_id', $clientId)
                ->field('id,ticket_num,title,status,post_time,last_reply_time')
                ->order('id', 'desc')
                ->limit($limits['ticket_limit'])
                ->select()
                ->toArray();

            $logs = Db::name('system_log')
                ->where('client_id', $clientId)
                ->field('id,description,ip,create_time')
                ->order('id', 'desc')
                ->limit($limits['log_limit'])
                ->select()
                ->toArray();
        }

        return [
            'status' => 200,
            'msg'    => '',
            'data'   => [
                'ticket' => [
                    'id'                => (int) $ticket['id'],
                    'ticket_num'        => (string) $ticket['ticket_num'],
                    'title'             => (string) $ticket['title'],
                    'content'           => self::stripContent($ticket['content'] ?? ''),
                    'status'            => (int) $ticket['status'],
                    'status_name'       => $status ? (string) $status['name'] : '',
                    'ticket_type_id'    => (int) $ticket['ticket_type_id'],
                    'ticket_type_name'  => $type ? (string) $type['name'] : '',
                    'client_id'         => $clientId,
                    'admin_id'          => (int) $ticket['admin_id'],
                    'post_time'         => (int) $ticket['post_time'],
                    'last_reply_time'   => (int) $ticket['last_reply_time'],
                    'replies'           => $replyList,
                ],
                'client'       => $client ?: null,
                'hosts'        => $hosts,
                'orders'       => $orders,
                'transactions' => $credits,
                'tickets'      => $tickets,
                'login_logs'   => $logs,
                'limits'       => $limits,
            ],
        ];
    }
}

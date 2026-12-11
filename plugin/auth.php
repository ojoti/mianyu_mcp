<?php

return [
    [
        'title'       => 'auth_plugin_mianyu_mcp',
        'url'         => 'index',
        'description' => 'MCP 接入',
        'parent'      => 'auth_plugin',
        'child'       => [
            [
                'title'       => 'auth_plugin_mianyu_mcp_token_list',
                'url'         => 'index',
                'description' => '查看 MCP 接入令牌与审计',
                'auth_rule'   => [
                    'addon\mianyu_mcp\controller\AdminTokenController::tokenList',
                    'addon\mianyu_mcp\controller\AdminTokenController::tokenLog',
                ],
            ],
            [
                'title'       => 'auth_plugin_mianyu_mcp_token_manage',
                'url'         => '',
                'description' => '管理 MCP 接入令牌',
                'auth_rule'   => [
                    'addon\mianyu_mcp\controller\AdminTokenController::create',
                    'addon\mianyu_mcp\controller\AdminTokenController::toggle',
                    'addon\mianyu_mcp\controller\AdminTokenController::delete',
                ],
            ],
            [
                'title'       => 'auth_plugin_mianyu_mcp_ticket_context',
                'url'         => '',
                'description' => '读取工单聚合上下文',
                'auth_rule'   => [
                    'addon\mianyu_mcp\controller\AdminTicketContextController::context',
                ],
            ],
        ],
    ],
];

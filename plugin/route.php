<?php

use think\facade\Route;

require_once __DIR__ . '/common.php';

# 公开换发组：不挂 CheckAdmin，限速在 TokenLogic 内
Route::post(DIR_ADMIN . '/v1/mianyu_mcp/token/exchange', "\\addon\\mianyu_mcp\\controller\\PublicTokenController@exchange")
    ->append(['_plugin' => 'mianyu_mcp', '_controller' => 'public_token', '_action' => 'exchange'])
    ->middleware(\app\http\middleware\ParamFilter::class);

Route::group(DIR_ADMIN . '/v1/mianyu_mcp', function () {
    Route::get('token', "\\addon\\mianyu_mcp\\controller\\AdminTokenController@tokenList")
        ->append(['_plugin' => 'mianyu_mcp', '_controller' => 'admin_token', '_action' => 'token_list']);
    Route::get('token/log', "\\addon\\mianyu_mcp\\controller\\AdminTokenController@tokenLog")
        ->append(['_plugin' => 'mianyu_mcp', '_controller' => 'admin_token', '_action' => 'token_log']);
    Route::post('token', "\\addon\\mianyu_mcp\\controller\\AdminTokenController@create")
        ->append(['_plugin' => 'mianyu_mcp', '_controller' => 'admin_token', '_action' => 'create']);
    Route::put('token/:id/toggle', "\\addon\\mianyu_mcp\\controller\\AdminTokenController@toggle")
        ->append(['_plugin' => 'mianyu_mcp', '_controller' => 'admin_token', '_action' => 'toggle']);
    Route::delete('token/:id', "\\addon\\mianyu_mcp\\controller\\AdminTokenController@delete")
        ->append(['_plugin' => 'mianyu_mcp', '_controller' => 'admin_token', '_action' => 'delete']);
    Route::get('ticket/:id/context', "\\addon\\mianyu_mcp\\controller\\AdminTicketContextController@context")
        ->append(['_plugin' => 'mianyu_mcp', '_controller' => 'admin_ticket_context', '_action' => 'context']);
})
    ->middleware(\app\http\middleware\CheckAdmin::class)
    ->middleware(\app\http\middleware\ParamFilter::class)
    ->middleware(\app\http\middleware\RejectRepeatRequest::class);

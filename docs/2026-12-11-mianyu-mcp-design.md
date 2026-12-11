# mianyu-mcp 设计文档

- 日期：2026-12-11
- 状态：已确认（用户批准设计，进入实现计划）
- 项目：IDCSMART V10 MCP 服务器（CLI/stdio 形态）
- 交付物：站点插件 `mianyu_mcp` + 命令行程序 `mianyu-mcp`

## 1. 背景与目标

IDCSMART V10（魔方财务）客户与管理员希望借助外部 AI 客户端（Claude Desktop、Cursor 等）完成日常事务：

- **客户侧**：管理自有服务器（电源、重装、VNC、流量、IP、连接信息），查账单/余额/流水，续费、充值、取支付链接，提交/回复工单，检索帮助与公告，管理 SSH 密钥等账户安全项。
- **管理员侧**：AI 辅助客服——读取工单与客户上下文，发送回复或写内部备注，接单/已解决/关闭，查询客户、订单、实例等。

约束（沿用既有红线）：

- 零系统文件改动：只允许新增 `public/plugins/addon/mianyu_mcp/` 内的文件；不得修改 `app/`、`config/`、`route/`、系统模板或其他插件。
- 交付形态已拍板：独立 CLI、stdio 传输（MCP 客户端本机拉起）。
- 工单回复会自动改状态并触发客户通知，写操作必须分级并带清晰的风险描述。
- 资金类边界：只做「下单 + 支付链接」，不代付、不代提现/退款申请。

## 2. 系统事实（调研结论，实现依据）

### 2.1 认证

- 客户 API 认证：`POST /api/v1/auth`（`route/api.php:19`），入参 `username`（邮箱/手机）+ `password`（API 密钥）；`ClientModel::apiAuth` 校验后签发 `is_api=true` 的 JWT（`app/common/model/ClientModel.php:3017-3093`）。该 JWT 可调用全部 `console/v1`（含模块插件路由），并自动跳过操作密码（`app/http/middleware/CheckClientOperatePassword.php:16-19`）。JWT 由 `create_jwt` 签发并写入吊销缓存 `login_token_<jwt>`（`app/common.php:230-265`）。
- 客户 API 密钥管理：`GET/POST /console/v1/api`、`PUT /console/v1/api/:id/white_list`、`DELETE /console/v1/api/:id`（`route/home.php:176-179`）；创建受系统配置 `client_create_api` 与客户白名单约束，明文密钥仅一次可见（`app/common/model/ApiModel.php:121-181`）。
- 管理员登录：`POST /admin/v1/login`（`route/admin.php:15`），图形验证码可配置开启（`AdminModel.php:471-491`），且可能要求短信/邮箱/TOTP 二次验证（`PublicController.php:98-105` 返回 `second_verify`）。**后台没有管理员 API Key 机制**。
- 管理员 JWT：`CheckAdmin` 中间件校验（`app/http/middleware/CheckAdmin.php:15-83`），密钥与客户隔离（`app/common.php:233-237`）；`create_jwt($adminInfo, $expire, true)` 可在站点内为指定管理员签发合法 JWT（payload 示例 `['id'=>..,'name'=>..,'remember_password'=>0,'is_admin'=>true]`，`AdminModel.php:658-676`）。
- 插件路由：插件 `route.php` 在插件启用后自动加载（`app/event/AppInit.php:394-431`），可声明 `console/v1/*`（挂 `CheckHome`）、`admin/v1/*`（挂 `CheckAdmin`）或无鉴权组；控制器可用 FQCN + `append(['_plugin'=>..,'_controller'=>..,'_action'=>..])` 接入插件权限体系（样例 `mianyu_ai_assistant/route.php:85-122`）。
- 插件安装：`POST /admin/v1/plugin/addon/:name` → `PluginModel::install`（`app/admin/model/PluginModel.php:226-431`），执行插件 `install()` 建表、反射 public 方法注册 Hook、灌 `sidebar.php` 菜单与 `auth.php` 权限节点（超管自动获权，`PluginModel.php:1140-1152`）。

### 2.2 客户业务接口（console/v1）

- 实例：`GET /console/v1/host`、`GET /console/v1/host/:id`、`GET /console/v1/host/:id/ip`（`route/home.php:123-137`）。
- 云主机 `mf_cloud`（`public/plugins/server/mf_cloud/route.php:29-132`）：`GET mf_cloud/:id/status|flow|log|remote_info|ip|disk|snapshot|backup|chart`；`POST mf_cloud/:id/on|off|reboot|hard_off|hard_reboot|vnc|reset_password|rescue|rescue/exit|reinstall`；镜像列表在产品级 `GET product/:id/mf_cloud/image`（`:12`）。
- 物理机 `mf_dcim`（`public/plugins/server/mf_dcim/route.php:28-75`）：`GET mf_dcim/:id/status|flow|log|remote_info|ip|reinstall_status`；`POST mf_dcim/:id/on|off|reboot|vnc|reset_password|rescue|rescue/exit|reinstall`；镜像列表 `GET product/:id/mf_dcim/image`（`:12`）。**无 hard_off/hard_reboot**。
- 重装入参（`mf_cloud/controller/home/CloudController.php:948-964`）：`image_id` 必填、`password` 与 `ssh_key_id` 二选一、`port` 必填、`format_data_disk` 可选；`is_api` 请求免二次验证码与操作密码。
- 账务：订单 `GET /console/v1/order`、`GET /console/v1/order/:id`；支付 `POST /console/v1/pay`、`GET /console/v1/pay/:id/status`、网关列表 `GET /console/v1/gateway`；充值 `POST /console/v1/recharge`；余额与流水 `GET /console/v1/account`、`GET /console/v1/credit`、`GET /console/v1/transaction`（`route/home.php:100-213`）。
- 续费（`idcsmart_renew` 插件，`public/plugins/addon/idcsmart_renew/route.php:31-59`）：`GET /console/v1/host/:id/renew`（续费周期与价格）、`POST /console/v1/host/:id/renew`（生成续费订单）。
- 工单（`idcsmart_ticket` 插件，`public/plugins/addon/idcsmart_ticket/route.php:27-76`）：`GET/POST console/v1/ticket`、`GET console/v1/ticket/:id`、`POST console/v1/ticket/:id/reply`、关闭/催单等。
- 帮助/公告/退款/SSH 密钥/子账户：对应 addon 插件路由（`idcsmart_help`、`idcsmart_announcement`、`idcsmart_refund`、`idcsmart_ssh_key`、`idcsmart_sub_account`），具体路径实现阶段以各自 `route.php` 为准。

### 2.3 管理端接口（admin/v1）

- 工单（`idcsmart_ticket/route.php:79-225`，中间件 `ParamFilter + CheckAdmin`）：列表 `GET admin/v1/ticket`、详情 `GET admin/v1/ticket/:id`、回复 `POST admin/v1/ticket/:id/reply`（入参 `content`≤3000、可选 `attachment`、`quote_reply_id`）、接单 `PUT :id/receive`、已解决 `PUT :id/resolved`、改状态 `PUT :id/status`、类型/状态/预回复/备注（`ticket/notes`）等。
- 回复副作用：`IdcsmartTicketModel::replyTicket`（`model/IdcsmartTicketModel.php:804-971`）强制 `status=3`、写 `last_reply_admin_id`、触发客户通知（邮件/短信）与下游推送；写 `active_log`。
- 客服查询：客户 `GET admin/v1/client` / `:id`、订单 `GET admin/v1/order?client_id=`、实例 `GET admin/v1/host?client_id=`、余额明细 `GET admin/v1/client/credit`、全局搜索 `GET admin/v1/global_search`（`app/admin/controller/CommonController.php:535`）。
- 敏感资金写操作存在人工确认需求，v1 不纳入（见 §9）。

## 3. 总体架构

```
Claude Desktop / Cursor / 任意 MCP 客户端
        │  stdio（MCP JSON-RPC）
        ▼
mianyu-mcp CLI（Node.js ≥20，TypeScript，@modelcontextprotocol/sdk）
        │  HTTPS + Bearer JWT
        ▼
IDCSMART V10 站点
 ├─ 原生接口 console/v1（客户）与 admin/v1（管理员）
 └─ 插件 mianyu_mcp
      ├─ 后台菜单「MCP 接入」：令牌生成/吊销/审计
      ├─ POST admin/v1/mianyu_mcp/token/exchange（公开组，MCP 令牌换管理员 JWT）
      └─ GET  admin/v1/mianyu_mcp/ticket/:id/context（CheckAdmin，工单上下文聚合）
```

设计取舍（已评估）：

| 方案 | 结论 |
|---|---|
| 纯 CLI 直连原生 API，不做插件 | 否决：管理员登录有验证码/二次验证，无法可靠自动化；且无聚合与令牌吊销 |
| 站点内 PHP 实现远程 MCP（HTTP/SSE） | 否决：与已拍板的 CLI 形态不符，PHP 侧 MCP 生态与测试成本高 |
| CLI stdio + 轻量插件（本方案） | 采用：认证可靠、复用原生 RBAC、增量最小 |

## 4. 认证与会话

### 4.1 客户模式

1. 客户在客户中心「API 密钥」页生成密钥（需后台开启 `client_create_api`，或由管理员代建），配置进 CLI。
2. CLI 启动或收到 401 时调用 `POST {site}/api/v1/auth`，body `{username, password}`（password 即 API 密钥）取 `data.jwt`。
3. 后续所有请求带 `Authorization: Bearer {jwt}`；`is_api` 跳过操作密码与短信验证，CLI 工具描述中明确提示写操作风险。
4. JWT 有效期短（默认 7200s 或站点配置），CLI 内存缓存，过期/吊销自动重取，不落盘。

### 4.2 管理员模式

1. 管理员在后台插件页「MCP 接入」创建 MCP 令牌：仅创建时展示一次明文，服务端只存 SHA-256 哈希；可设有效期（30/90/180 天/永久，默认 90 天），可随时禁用/删除。
2. CLI 调用 `POST {site}/admin/v1/mianyu_mcp/token/exchange`，body `{token}`。
3. 插件校验令牌（存在、未禁用、未过期、限速）后，按绑定管理员信息调用 `create_jwt($adminInfo, 43200, true)` 签发 12 小时管理员 JWT，返回 `{jwt, expire_time, admin:{id,name}}`，并写换发审计日志。
4. CLI 用该 JWT 直调原生 `admin/v1/*`，系统 `CheckAdmin` + RBAC 按真实管理员身份生效；JWT 过期或 401 时重新换发（令牌被吊销即失败）。
5. 后台目录（`DIR_ADMIN`）安装时可随机化（如 `/myadmin`）：CLI 以配置 `adminPath`（默认 `/admin`，环境变量 `MIANYU_ADMIN_PATH`）统一改写 `/admin/*` 前缀，其余路径不受影响。
5. 安全说明：持有 MCP 令牌等价于持有该管理员的一次性登录能力，文档中要求按密码级别保管；换发端点限速（每 IP 10 次/分钟）并记录失败日志。

### 4.3 令牌与吊销

- 令牌格式：`mymcp_` + 40 位随机字符；服务端按明文 SHA-256 哈希检索记录（哈希等值查询，等价安全）。
- 禁用/删除令牌后：已换发的管理员 JWT 仍有效至过期（最长 12h），新换发立即失败；文档明示。
- 管理员被禁用/删除时，换发端点校验管理员状态并拒绝。

### 4.4 会话与错误处理

| 场景 | 行为 |
|---|---|
| 401 / token 失效 | 自动重新认证一次，重试原请求；再失败则返回可读错误（提示刷新配置或重建令牌） |
| 网络超时 | 默认 20s（20000ms）；GET/HEAD 超时重试一次（约 500ms 退避），再失败报错 |
| 业务错误 | 原生返回 `{status:400,msg}`，透传 `msg` 并附加处置建议（如 `host_is_not_exist` → 「实例不存在或不属于当前账号」） |
| 5xx | GET/HEAD 在 5xx 时重试一次后报错（POST/PUT/DELETE 不重试），提示稍后再试 |

> 重试仅针对幂等方法 GET/HEAD（超时与 5xx 均适用）；POST/PUT/DELETE 不重试，避免重复副作用。

## 5. 插件 mianyu_mcp

### 5.1 基本信息

- 目录：`public/plugins/addon/mianyu_mcp/`
- 命名空间/类：`addon\mianyu_mcp` / `MianyuMcp`（`parse_name('mianyu_mcp',1)`）
- 版本：1.0.0；语言：中/英（沿用插件 lang 机制，首版中文完备、英文键齐全）
- 后台菜单（sidebar.php）：顶层「MCP 接入」，子项「接入令牌」（url `index`）
- 权限节点（auth.php）：
  - `auth_plugin_mianyu_mcp`（顶层）
  - `token_list`：`AdminTokenController::tokenList`
  - `token_manage`：`AdminTokenController::create|delete|toggle`
  - `ticket_context`：`AdminTicketContextController::context`
- 不注册任何 Hook 业务方法（避免主类 public 方法被反射注册为全局 Hook，工具方法一律放独立类）。

### 5.2 数据表（install.sql.php，自动建表）

`addon_mianyu_mcp_token`：

| 字段 | 类型 | 说明 |
|---|---|---|
| id | int PK AI | |
| admin_id | int | 绑定管理员 |
| name | varchar(100) | 令牌备注名 |
| token_prefix | varchar(16) | 明文前 8 位，便于识别 |
| token_hash | char(64) | SHA-256 |
| expire_time | int | 0=永久，否则 Unix 时间戳 |
| status | tinyint | 1 启用 / 0 禁用 |
| last_exchange_time | int | 最近换发时间 |
| last_exchange_ip | varchar(64) | 最近换发 IP |
| create_time / update_time | int | |

`addon_mianyu_mcp_exchange_log`：

| 字段 | 类型 | 说明 |
|---|---|---|
| id | int PK AI | |
| token_id | int | 可为 0（无效令牌） |
| admin_id | int | 0=未识别 |
| ip | varchar(64) | |
| user_agent | varchar(255) | |
| result | tinyint | 1 成功 / 0 失败 |
| msg | varchar(255) | 失败原因 |
| create_time | int | |

卸载时 DROP 两张表（沿用 `mianyu_ai_assistant` 的 install/uninstall 模式）。

### 5.3 路由（route.php）

```php
// 公开换发组：不挂 CheckAdmin，仅 ParamFilter + 控制器内限速
Route::post('admin/v1/mianyu_mcp/token/exchange',
    "\\addon\\mianyu_mcp\\controller\\PublicTokenController@exchange")
    ->middleware(\app\http\middleware\ParamFilter::class);

// 管理页配置与令牌管理：CheckAdmin + RejectRepeatRequest + 插件权限
Route::group(DIR_ADMIN . '/v1/mianyu_mcp', function () {
    // tokenList / create / toggle / delete / ticket/:id/context
})->middleware(\app\http\middleware\CheckAdmin::class)
  ->middleware(\app\http\middleware\ParamFilter::class)
  ->middleware(\app\http\middleware\RejectRepeatRequest::class);
```

说明：

- 换发端点的控制器不得继承 `PluginAdminBaseController`（否则需管理员 JWT，产生鸡生蛋问题）；令牌校验、限速、审计全部在控制器/逻辑层完成。
- 管理端控制器继承插件管理基类并 `append(['_plugin'=>'mianyu_mcp','_controller'=>...,'_action'=>...])`，权限节点在 `auth.php` 声明后由系统拦截。
- 换发响应使用 POST + JSON，避免令牌出现在 URL/日志。

### 5.4 换发端点协议

`POST /admin/v1/mianyu_mcp/token/exchange`

请求：`{"token": "mymcp_xxx"}`

成功（200）：`{"status":200,"msg":"","data":{"jwt":"...","expire_time":1730000000,"admin":{"id":1,"name":"admin"}}}`

失败（400）：`{"status":400,"msg":"令牌无效或已禁用"}`（统一措辞，不区分具体原因，防探测）

限速：每 IP 每分钟 10 次；连续失败 20 次锁定 10 分钟（Cache 计数）。所有尝试写 `exchange_log`。

### 5.5 工单上下文聚合端点

`GET /admin/v1/mianyu_mcp/ticket/:id/context?ticket_reply_limit=10&order_limit=5&host_limit=10&credit_limit=10&ticket_limit=5&log_limit=5`

权限：`CheckAdmin` + 插件权限节点 + 业务校验（超管 id=1 直通；否则该管理员必须属于工单所属类型的成员，`addon_idcsmart_ticket_type_admin_link`，与原生工单权限一致）。

返回聚合结构（只读，字段裁剪到 AI 需要的最小集；`client_id` 为 0 时 `client` 为 null，其余列表为空数组）：

```json
{
  "ticket": {"id, ticket_num, title, content, status, status_name, ticket_type_id, ticket_type_name, client_id, admin_id, post_time, last_reply_time, replies:[{id, type, rel_id, content, create_time}]},
  "client": {"id, username, email, phone, credit, status, create_time, last_login_time, last_login_ip"},
  "hosts": [{"id, name, product_id, status, due_time, active_time, billing_cycle, create_time"}],
  "orders": [{"id, type, status, amount, create_time, update_time"}],
  "transactions": [{"id, type, amount, credit, notes, create_time"}],
  "tickets": [{"id, ticket_num, title, status, post_time, last_reply_time"}],
  "login_logs": [{"id, description, ip, create_time"}],
  "limits": {"ticket_reply_limit, order_limit, host_limit, credit_limit, ticket_limit, log_limit"}
}
```

数据来源：原生表只读查询（工单表、客户表、host、order、client_credit、system_log 登录记录）；敏感字段脱敏（客户密码类字段不返回）。模块运行信息（module_type / power_status / dedicate_ip）不聚合：该端点保持只读、轻量与无远程调用，模块状态由 CLI 侧按需调用原生接口获取。

### 5.6 后台页面

`template/admin/index.html`（Vue2+ElementUI，沿用系统后台模板风格）：

- 令牌列表（名称、前缀、绑定管理员、有效期、状态、最近换发时间/IP）
- 新建令牌弹窗（名称、有效期）→ 成功后一次性展示明文与「复制」按钮，明确提示「只显示一次」
- 禁用/启用、删除（删除二次确认）
- 使用说明区块：CLI 安装、`mianyu-mcp init`、客户 API 密钥获取路径
- 页面通过 `GET admin/v1/mianyu_mcp/token` 拉取列表

### 5.7 安装/卸载/升级

- `install()`：执行 `install.sql.php`（CREATE TABLE IF NOT EXISTS + 前缀替换，防重复函数定义）。
- `uninstall()`：DROP 两张表（仅限本插件表）。
- `upgrade()`：v1 调用 `ensureTables()`（幂等 `CREATE TABLE IF NOT EXISTS`）补齐数据表。
- 安装后需在后台「插件」页启用，路由才会装载（`AppInit.php:394-431`）。

## 6. CLI mianyu-mcp

### 6.1 技术栈与命令

- Node.js ≥ 20，TypeScript；官方 `@modelcontextprotocol/sdk`（stdio Server）；`zod` 做入参 schema；`vitest` 测试。
- 三个命令：
  - `mianyu-mcp init`：交互式向导（站点地址、模式 customer/admin、凭证、只读开关），执行认证自检，写入 `~/.mianyu-mcp/config.json`，并输出 Claude Desktop / Cursor 配置片段；支持非交互参数用于脚本化。
  - `mianyu-mcp serve`：以 stdio 启动 MCP 服务器（MCP 客户端配置调用此命令）。
  - `mianyu-mcp doctor`：连通性、认证、令牌到期时间、模块能力自检，输出诊断报告。
- **stdout 只允许输出 MCP JSON-RPC**；日志一律写 stderr 与文件。

### 6.2 配置

优先级：命令行参数 > 环境变量 > 配置文件。

```json
{
  "site": "https://example.com",
  "mode": "customer",
  "customer": {"username": "you@example.com", "apiKey": "..."},
  "admin": {"token": "mymcp_..."},
  "readonly": false,
  "timeoutMs": 20000,
  "lang": "zh-CN"
}
```

环境变量：`MIANYU_SITE` / `MIANYU_MODE` / `MIANYU_USERNAME` / `MIANYU_API_KEY` / `MIANYU_ADMIN_TOKEN` / `MIANYU_ADMIN_PATH` / `MIANYU_READONLY` / `MIANYU_TIMEOUT_MS` / `MIANYU_TIMEZONE` / `MIANYU_LOG_FILE` / `MIANYU_MCP_CONFIG`（与实现一致）。

配置文件权限 0600；令牌/密钥只存本地，不写日志。

### 6.3 内部模块

```
cli/
  src/index.ts            # 命令路由
  src/commands/init.ts    # 向导
  src/commands/serve.ts   # MCP stdio server
  src/commands/doctor.ts  # 自检
  src/config.ts           # 配置读取/校验
  src/http.ts             # fetch 封装：超时、重试、401 重认证、错误映射
  src/auth/customer.ts    # /api/v1/auth 换 JWT
  src/auth/admin.ts       # 插件换发端点换 JWT
  src/module-probe.ts     # 实例模块探测与缓存
  src/tools/customer/*.ts # 客户工具（servers/billing/tickets/content/account）
  src/tools/admin/*.ts    # 管理员工具（tickets/cs-query）
  src/logger.ts           # stderr + 文件日志（脱敏）
```

### 6.4 MCP 工具约定

- 工具名全局唯一（两种模式互斥注册，客户名不带前缀，管理员统一 `admin_` 前缀）。
- 每个工具：中文描述 + `annotations`（`readOnlyHint` / `destructiveHint`）；列表类默认 `limit=20`，支持 `page`。
- 返回：`content:[{type:"text", text:...}]` 为主；数据结构稳定、去除原生冗余字段；时间同时给 Unix 与 `YYYY-MM-DD HH:mm:ss`（站点时区）。
- 写类工具描述必须写明副作用（如「将立即重启实例」「将发送给客户并触发通知」）。
- `readonly: true` 时只注册 L1 工具（见 §9）。

## 7. 工具清单

### 7.1 客户模式（34）

| 工具 | 说明 | 原生端点 | 读/写 |
|---|---|---|---|
| `server_list` | 我的实例列表（状态/到期/IP/模块类型） | `GET /console/v1/host` | 读 |
| `server_get` | 实例详情 | `GET /console/v1/host/:id` | 读 |
| `server_status` | 实时电源/运行状态（模块自适应） | `GET /console/v1/{mf_cloud\|mf_dcim}/:id/status` | 读 |
| `server_power` | 开机/关机/重启/硬重启/硬关机 | `POST /console/v1/{module}/:id/{on\|off\|reboot\|hard_reboot\|hard_off}`（mf_dcim 无 hard_*） | 写 |
| `server_traffic` | 流量/带宽用量与限额 | `GET /console/v1/{module}/:id/flow` | 读 |
| `server_vnc` | 获取 VNC 临时链接（30 分钟）与密码 | `POST /console/v1/{module}/:id/vnc` | 写（生成会话） |
| `server_images` | 可重装镜像列表 | `GET /console/v1/product/:product_id/{module}/image`（product_id 取自实例详情） | 读 |
| `server_reinstall` | 重装系统 | `POST /console/v1/{module}/:id/reinstall`（`image_id`,`password`\|`ssh_key_id`,`port`,`format_data_disk`） | 写 |
| `server_reset_password` | 重置服务器密码 | `POST /console/v1/{module}/:id/reset_password` | 写 |
| `server_rescue` | 进入/退出救援模式 | `POST /console/v1/{module}/:id/rescue`、`.../rescue/exit` | 写 |
| `server_connection` | SSH/RDP 连接信息 | `GET /console/v1/{module}/:id/remote_info` + `/host/:id/ip` | 读 |
| `server_logs` | 实例操作日志 | `GET /console/v1/{module}/:id/log` | 读 |
| `balance_get` | 余额（含冻结） | `GET /console/v1/account` | 读 |
| `bill_list` | 账单/订单列表（状态/类型筛选） | `GET /console/v1/order` | 读 |
| `bill_get` | 账单详情 | `GET /console/v1/order/:id` | 读 |
| `bill_pay_link` | 获取支付链接/二维码（不代付） | `POST /console/v1/pay` + `GET /console/v1/gateway` | 写（仅发起） |
| `transaction_list` | 余额流水 | `GET /console/v1/transaction`、`GET /console/v1/credit` | 读 |
| `renew_quote` | 续费周期与价格 | `GET /console/v1/host/:id/renew` | 读 |
| `renew_create` | 生成续费订单 | `POST /console/v1/host/:id/renew` | 写 |
| `recharge_create` | 生成充值订单 | `POST /console/v1/recharge` | 写 |
| `refund_info` | 退款申请进度与可退信息 | `GET /console/v1/refund`、`GET /console/v1/refund/host/:id/refund`、`GET /console/v1/refund/pending/amount` | 读 |
| `ticket_list` | 我的工单列表 | `GET /console/v1/ticket` | 读 |
| `ticket_get` | 工单详情与回复 | `GET /console/v1/ticket/:id` | 读 |
| `ticket_create` | 提交工单 | `POST /console/v1/ticket` | 写 |
| `ticket_reply` | 回复工单 | `POST /console/v1/ticket/:id/reply` | 写 |
| `ticket_close` | 关闭工单 | `PUT /console/v1/ticket/:id/close` | 写 |
| `help_search` | 帮助文档检索 | help 插件搜索接口 | 读 |
| `announcement_list` | 公告列表 | announcement 插件列表接口 | 读 |
| `profile_get` | 账户资料 | `GET /console/v1/account` | 读 |
| `sshkey_list` / `sshkey_create` / `sshkey_delete` | SSH 密钥管理 | ssh_key 插件路由 | 读/写 |
| `apikey_list` | 我的 API 密钥列表 | `GET /console/v1/api` | 读 |
| `subaccount_list` | 子账户列表 | sub_account 插件路由 | 读 |

> 帮助/公告/退款/SSH/子账户插件路由路径以实现阶段其 `route.php` 为准（均已确认插件存在）。
> `bill_pay_link` 的网关入参与返回结构以实现阶段验证（`PayController`/`OrderTmpModel`）为准。

### 7.2 管理员模式（16）

| 工具 | 说明 | 原生端点 | 读/写 |
|---|---|---|---|
| `admin_ticket_list` | 工单列表（状态/部门/关键词/客户筛选） | `GET /admin/v1/ticket` | 读 |
| `admin_ticket_get` | 工单详情与全部回复 | `GET /admin/v1/ticket/:id` | 读 |
| `admin_ticket_context` | 客服上下文聚合（客户+余额+实例+订单+历史工单+登录日志） | `GET /admin/v1/mianyu_mcp/ticket/:id/context`（插件） | 读 |
| `admin_ticket_reply` | 发送回复（改状态为已回复并通知客户） | `POST /admin/v1/ticket/:id/reply` | 写（高） |
| `admin_ticket_note` | 内部备注（客户不可见） | `POST /admin/v1/ticket/:id/notes` 等原生备注路由 | 写 |
| `admin_ticket_handle` | 接单/已解决/关闭 | `PUT /admin/v1/ticket/:id/{receive\|resolved\|status}` | 写 |
| `admin_ticket_types` | 工单部门/类型与状态字典 | `GET /admin/v1/ticket/type`、`ticket/status` | 读 |
| `admin_prereply_list` | 预设回复列表（话术参考） | `GET /admin/v1/ticket/prereply` | 读 |
| `admin_client_get` | 客户资料（余额/统计/登录记录） | `GET /admin/v1/client/:id` | 读 |
| `admin_client_orders` | 客户订单列表 | `GET /admin/v1/order?client_id=` | 读 |
| `admin_order_get` | 订单详情 | `GET /admin/v1/order/:id` | 读 |
| `admin_client_hosts` | 客户实例列表 | `GET /admin/v1/host?client_id=` | 读 |
| `admin_host_get` | 实例详情 | `GET /admin/v1/host/:id` | 读 |
| `admin_client_credits` | 客户余额明细 | `GET /admin/v1/client/:id/credit` | 读 |
| `admin_search` | 全局搜索（客户/产品/实例） | `GET /admin/v1/global_search` | 读 |
| `admin_help_search` | 帮助文档检索 | help 插件后台接口 | 读 |

## 8. 实例模块适配

- 判定策略：对实例 id 依次调用 `GET console/v1/mf_cloud/:id/status` 与 `GET console/v1/mf_dcim/:id/status`；返回 200 即命中并缓存（进程内 Map），两者均失败则报「实例不存在或模块暂不支持（idcsmart_common 暂不纳入 v1）」。
- mf_dcim 不支持的电源动作（hard_off/hard_reboot）由工具层拒绝并给出说明。
- 状态映射：原生状态 `pending/on/off/suspend/operating/fault` → 中文文案；主机业务状态 `Failed` 前台显示为 `Pending` 的行为在输出中如实标注。
- VNC：只返回临时链接与密码字段，链接 30 分钟过期；工具描述提示需浏览器打开，AI 无法代理画面。

## 9. 安全分级与排除项

| 级别 | 内容 | 策略 |
|---|---|---|
| L1 读 | 全部查询/搜索/状态 | 直接执行 |
| L2 写 | 电源操作、重装、重置密码、救援、VNC 会话、工单创建/回复/关闭、SSH 密钥增删、续费/充值/账单下单、支付链接、内部备注/工单处理 | 注册但带 `destructiveHint` 与副作用描述；依赖 MCP 客户端确认 |
| L3 人工 | 资金类后台写（余额调账、退款审核、提现打款、订单改价/标记已付） | v1 **不提供** |
| L4 禁止 | 删除客户/订单/实例/工单，客户改密/换绑手机邮箱/二次验证变更，管理员账号操作，管理员实例电源操作（操作密码门禁） | v1 **不提供** |

- 客户模式 `readonly: true` 仅注册 L1。
- 明确排除：余额代付、退款/提现申请提交（仅允许查询进度）、发票申请（Pro 插件，依赖不确定）。
- 管理员令牌安全要求：仅存哈希、一次性展示、可吊销、限速、审计；文档强调令牌视同密码。

## 10. 边界与已知限制

1. 客户需先在控制台生成 API 密钥；若站点关闭 `client_create_api`，需管理员代建（文档说明）。
2. 支付必须由客户在浏览器完成；CLI 只返回网关支付链接/二维码内容。
3. VNC 仅链接；令牌 30 分钟过期。
4. 管理员 JWT 由插件代签，绕过登录二次验证属于设计意图（令牌持有人即受信设备），因此令牌保管要求等同密码。
5. 本机 PHP CLI 无法连库（`pdo_mysql` 不可用），插件建表与端点验证需在真实站点完成（见记忆 project-php-cli-env）。
6. `idcsmart_common`（nokvm）模块与下游代理实例不纳入 v1。
7. 原生接口部分 PHPDoc 与实际参数可能不一致（如支付参数），实现阶段逐一核对控制器源码。
8. 时区：接口返回 Unix 时间戳，CLI 按站点时区格式化（时区来自 CLI 配置 `timeZone`，默认 `Asia/Shanghai`）。
9. `CheckAdmin` 会校验 JWT IP 与管理员最近登录 IP（当站点开启 `admin_login_check_ip` 或存在 IP 白名单时），并要求存在近期管理员登录记录。MCP 运行环境与管理员浏览器登录 IP 不一致时可能被拒绝，此时需同 IP 运行或由站点管理员调整该安全设置；v1 不绕过。另外，MCP 换取 JWT 后需在 2 小时内有管理员浏览活动以维持“最近操作时间”（`remember_password=1` 时不受 2 小时自动登出限制）。

## 11. 测试与验收

插件：

- `php -l` 全量语法检查（忽略本机扩展启动警告）。
- 真实站点：安装启用 → 后台创建令牌 → curl 换发 JWT → 用 JWT 调 `GET admin/v1/ticket` 验证 RBAC → 禁用令牌后换发失败 → 换发日志与限速生效 → 非超管无工单类型权限时聚合端点返回拒绝。
- 卸载后两张表被清理且无残留。

CLI：

- vitest 单元测试：配置优先级、401 重认证、超时重试、错误映射、模块探测、工具注册（readonly 过滤）。
- mock 站点集成测试：认证 + 各工具请求形状。
- 真实站点手动回归：客户「查实例→重启→查流量→取支付链接」；管理员「查工单→看上下文→发回复（确认副作用）→写内部备注」。

验收标准：

- 客户在 Claude Desktop/Cursor 完成上述两条客户链路。
- 管理员完成上述两条管理链路；回复后站点工单状态为已回复且客户收到通知。
- 全程零系统文件改动（仅新增插件目录与 CLI 项目目录）。

## 12. 打包与分发（v1.0.0 as-built）

- 插件：`mianyu_mcp-plugin.zip`（根目录为 `mianyu_mcp/`，后台插件安装上传）。
- CLI：`mianyu-mcp-1.0.0.tgz`（`npm i -g ./mianyu-mcp-1.0.0.tgz`）。
- CLI 离线包：`mianyu-mcp-1.0.0-offline.zip`（解压出 `package/`：`dist/index.js` + `package.json` + `bin/` 包装脚本，需 Node ≥20）。
- npm 公共仓库发布为发布方可选步骤；发布后 `npx mianyu-mcp` / `npm i -g mianyu-mcp` 可用。
- 文档：`mianyu-mcp/docs/使用指南.md`（安装、init、Claude Desktop/Cursor 配置、API 密钥获取、令牌管理、故障排查）。

## 13. 里程碑（供实现计划细化）

1. 插件骨架可安装：主类、info、sidebar、auth、install.sql、语言、后台页面壳。
2. 令牌管理与换发端点（含限速、审计）+ 后台页面交互。
3. 工单上下文聚合端点（权限校验 + 脱敏）。
4. CLI 骨架：init/serve/doctor、配置、HTTP、双认证、错误映射、日志。
5. 客户工具四组（服务器 → 账务 → 工单内容 → 账户安全）。
6. 管理员工具两组（工单核心 → 客服查询）。
7. 测试、文档、打包、真实站点回归。

## 14. 参考文件

- 认证：`app/common.php:230-265`、`app/common/model/ClientModel.php:3017-3093`、`app/http/middleware/CheckAdmin.php`、`app/http/middleware/CheckHome.php`
- 插件机制：`app/event/AppInit.php:394-431`、`app/admin/model/PluginModel.php:226-431`、`public/plugins/addon/mianyu_ai_assistant/{route.php,sidebar.php,auth.php,install.sql.php}`
- 工单：`public/plugins/addon/idcsmart_ticket/route.php`、`model/IdcsmartTicketModel.php:804-971`
- 实例：`public/plugins/server/mf_cloud/route.php`、`public/plugins/server/mf_dcim/route.php`、`public/plugins/server/mf_cloud/controller/home/CloudController.php:948-982`
- 客户财务：`route/home.php:100-213`、`public/plugins/addon/idcsmart_renew/route.php`
- 管理端：`route/admin.php`、`app/admin/controller/{Client,Order,Host,Common}Controller.php`

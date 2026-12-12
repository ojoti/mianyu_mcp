# mianyu_mcp

IDCSMART V10 的 [MCP（Model Context Protocol）](https://modelcontextprotocol.io) 服务器，让 Claude、Cherry Studio、Cursor 等 AI 客户端以两种身份接入 IDCSMART：

- **客户侧**：34 个工具（21 个只读）——实例管理、账务账单、订单、工单与回复、账户与 API 密钥。
- **管理员侧**：16 个工具（13 个只读）——工单处理（列表/详情/上下文聚合/回复/备注/接单）、客户与订单/实例查询、预回复。

设计原则：**不改动 IDCSMART 系统文件**（插件仅新增目录），凭证最小暴露，资金操作边界明确（不代付、不退款、不提现、不开票）。

## 组成

```
plugin/   IDCSMART 站点插件（上传到 public/plugins/addon/mianyu_mcp）
cli/      独立 Node.js CLI（stdio MCP，Node >= 20）
docs/     设计文档与使用指南
```

## 功能概览

**客户侧**（以客户 API 密钥鉴权，`is_api` 身份，跳过操作密码与短信）：

- 实例：列表、详情、开机/关机/重启、重装系统、续费询价与下单
- 账务：余额与流水、充值（仅跳转支付）、账单
- 订单：列表与详情
- 工单：列表、详情、创建、回复（含附件）
- 账户：资料与 API 密钥管理

**管理员侧**（MCP 令牌换发管理员 JWT，RBAC 按真实管理员身份生效）：

- 工单：列表、详情、上下文聚合（客户/实例/订单/流水/历史工单/登录日志一次取齐）、回复、内部备注、接单、改状态
- 查询：客户、订单、实例、余额明细、全局搜索
- 预回复短语

> 工具清单以运行时 `tools/list` 为准；只读模式（`MIANYU_READONLY=1`）仅暴露 21/13 个只读工具。

## 安装

### 1. 站点插件

1. 将 `plugin/` 目录上传到站点 `public/plugins/addon/mianyu_mcp`。
2. 后台「插件管理」安装并启用（懒加载建表，可重复安装）。
3. 超级管理员在「MCP 接入 → 接入令牌」创建令牌；明文只显示一次。

### 2. CLI

从 [Releases](https://github.com/ojoti/mianyu_mcp/releases) 下载 `v1.0.0` 附件，任选其一：

```bash
# npm 包（全局安装）
npm install -g ./mianyu-mcp-1.0.0.tgz
mianyu-mcp --version

# 或离线包：解压 mianyu-mcp-1.0.0-offline.zip，使用 package/bin/mianyu-mcp
```

`npm install -g mianyu-mcp` / `npx mianyu-mcp` 在发布到 npm 公共仓库后可用（当前未发布）。

从源码构建：

```bash
cd cli
npm install
npm run typecheck && npm test
npm run build
node dist/index.js --help
```

### 3. 初始化

```bash
# 客户模式（API 密钥在客户中心「API 密钥」创建）
mianyu-mcp init --site https://idc.example.com --mode customer \
  --username you@example.com --api-key YOUR_API_KEY

# 管理员模式（令牌在后台「MCP 接入 → 接入令牌」创建）
mianyu-mcp init --site https://idc.example.com --mode admin \
  --admin-token mymcp_xxxxxxxxxxxxxxxx
```

后台目录若为安装时随机生成（例如 `https://idc.example.com/myadmin/`），管理员模式需同时指定 `--admin-path /myadmin`（或环境变量 `MIANYU_ADMIN_PATH`）。

配置写入 `~/.mianyu-mcp/config.json`（权限 0600），环境变量优先。

### 4. MCP 客户端配置

```json
{
  "mcpServers": {
    "mianyu": {
      "command": "mianyu-mcp",
      "args": ["serve"],
      "env": {
        "MIANYU_SITE": "https://idc.example.com",
        "MIANYU_MODE": "admin",
        "MIANYU_ADMIN_TOKEN": "mymcp_xxxxxxxxxxxxxxxx",
        "MIANYU_ADMIN_PATH": "/myadmin"
      }
    }
  }
}
```

客户模式把 `MIANYU_MODE` 改为 `customer`，用 `MIANYU_USERNAME` + `MIANYU_API_KEY` 替代管理员令牌，无需 `MIANYU_ADMIN_PATH`。离线包把 `command` 换成 `node`，`args` 首项指向解压后的 `package/dist/index.js`。

### 环境变量

`MIANYU_SITE`、`MIANYU_MODE`、`MIANYU_USERNAME`、`MIANYU_API_KEY`、`MIANYU_ADMIN_TOKEN`、`MIANYU_ADMIN_PATH`、`MIANYU_READONLY`、`MIANYU_TIMEOUT_MS`、`MIANYU_TIMEZONE`、`MIANYU_LOG_FILE`、`MIANYU_MCP_CONFIG`。

## 安全模型

- MCP 令牌 `mymcp_` + 40 位随机字符，仅创建时展示一次；服务端只存 SHA-256 哈希，可随时停用/删除。
- 换发端点每 IP 限速 10 次/分钟，成功与失败均写审计日志；签发 12 小时管理员 JWT。
- 客户侧使用官方 API 密钥机制；CLI 内存缓存 JWT，不落盘；日志对令牌、密钥、JWT 统一脱敏。
- 只读模式可隐藏全部写操作；写操作会触发真实副作用，AI 调用前应确认。
- 资金边界：不提供余额支付、退款、提现、开票工具；充值仅返回官方支付跳转。

## 兼容性

- IDCSMART V10（在 10.7.2 上完成真机验证）
- PHP 插件依赖宿主系统；CLI 需要 Node.js >= 20

## 文档

- [使用指南](docs/使用指南.md)
- [设计文档](docs/2026-12-11-mianyu-mcp-design.md)
- [CLI README](cli/README.md)

## 贡献者 (Contributors)

- [@vexify-build](https://github.com/vexify-build) — 安全与健壮性审查、Bug 修复（CLI 端）
- [@vexify-root](https://github.com/vexify-root) — 审查发起与贡献协调

## License

[Apache-2.0](LICENSE)

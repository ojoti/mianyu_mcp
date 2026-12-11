# mianyu-mcp

IDCSMART V10 的 MCP 服务器，提供客户侧 34 个工具（实例、账务、工单内容、账户）或管理员侧 16 个工具（工单处理与客户查询）。

## 要求

- Node.js >= 20
- 站点已安装并启用 `mianyu_mcp` 插件（管理员模式必须）

## 安装

交付包为本地压缩包（npm 公共仓库尚未发布），在包所在目录执行：

```bash
npm install -g ./mianyu-mcp-1.0.0.tgz
mianyu-mcp --version
```

离线环境：解压 `mianyu-mcp-1.0.0-offline.zip` 得到 `package/` 目录，可直接运行 `node package/dist/index.js --version`；或把 `package/bin` 加入 PATH 使用 `mianyu-mcp`（Windows 为 `mianyu-mcp.cmd`）。需 Node.js >= 20。

> `npm install -g mianyu-mcp` 与 `npx -y mianyu-mcp` 仅在包发布到 npm 公共仓库后可用（当前尚未发布）。

## 初始化

```bash
# 客户模式：API 密钥在客户中心「API 密钥」创建
mianyu-mcp init --site https://idc.example.com --mode customer \
  --username you@example.com --api-key YOUR_API_KEY

# 管理员模式：令牌在后台「MCP 接入 → 接入令牌」创建
mianyu-mcp init --site https://idc.example.com --mode admin --admin-token mymcp_xxx
```

配置保存于 `~/.mianyu-mcp/config.json`（权限 0600）。也可以全部用环境变量：
`MIANYU_SITE`、`MIANYU_MODE`、`MIANYU_USERNAME`、`MIANYU_API_KEY`、`MIANYU_ADMIN_TOKEN`、`MIANYU_ADMIN_PATH`、`MIANYU_READONLY`、`MIANYU_TIMEOUT_MS`、`MIANYU_TIMEZONE`、`MIANYU_LOG_FILE`、`MIANYU_MCP_CONFIG`。

## 诊断

```bash
mianyu-mcp doctor
```

依次检查 Node 版本、配置、站点连通、JWT 换发与受保护接口访问。

## MCP 客户端配置

Cherry Studio / Claude Desktop / Cursor 的 `mcpServers` 示例：

```json
{
  "mcpServers": {
    "mianyu": {
      "command": "mianyu-mcp",
      "args": ["serve"],
      "env": {
        "MIANYU_SITE": "https://idc.example.com",
        "MIANYU_MODE": "customer",
        "MIANYU_USERNAME": "you@example.com",
        "MIANYU_API_KEY": "YOUR_API_KEY"
      }
    }
  }
}
```

离线包变体（解压后的 `package/`）：

```json
{
  "mcpServers": {
    "mianyu": {
      "command": "node",
      "args": ["<解压路径>/package/dist/index.js", "serve"],
      "env": {
        "MIANYU_SITE": "https://idc.example.com",
        "MIANYU_MODE": "customer",
        "MIANYU_USERNAME": "you@example.com",
        "MIANYU_API_KEY": "YOUR_API_KEY"
      }
    }
  }
}
```

管理员模式把 `MIANYU_MODE` 换成 `admin`，并改用 `MIANYU_ADMIN_TOKEN`。后台目录随机化时（如 `/myadmin`）另加 `MIANYU_ADMIN_PATH`。

## 只读模式

设置 `MIANYU_READONLY=1`：客户侧仅暴露 21 个只读工具，管理员侧仅暴露 13 个只读工具。适合仅需查询的场景。

## 安全边界

- 不代付、不退款、不提交提现、不开票；付款只生成网关链接，由客户在浏览器完成。
- 不删除实例/订单，不修改客户密码、邮箱、手机号与双因素设置。
- 管理员工具不执行资金写入、实例电源操作或管理员账户操作。
- 令牌等价于密码；日志会对 JWT、API 密钥、MCP 令牌脱敏。

## 常见问题

- 客户认证失败：检查 API 密钥及其 IP 白名单；MCP 运行机器的出口 IP 必须在白名单内。
- 管理员认证失败：后台若开启「登录 IP 校验」，MCP 必须与管理员登录在同一出口 IP；插件令牌需未停用/过期。
- 管理员 JWT 12 小时有效，工具会在到期前自动重新换发。

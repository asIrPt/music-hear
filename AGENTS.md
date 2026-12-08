# AGENTS.md

面向 AI 编码代理的安装说明。目标：在你拥有 shell 与目标 bot 目录写权限的前提下，尽量自动完成 `music-hear` 的安装。

当前版本：**0.1.2**

## 0. 先决条件

- 能访问仓库：`https://github.com/asIrPt/music-hear`（Private）。如果当前环境没有权限，先让用户提供只读 token 或把仓库设为 Public。
- Node.js 18+（安装器与分析服务需要）。
- 需要 MP3/OGG/FLAC/M4A/AMR 时，目标机器需要 ffmpeg；WAV 和 SILK 不需要。
- Python 适配器需要 Python 3.10+；Mirai 需要 JDK 17+ / Gradle 8+；ZeroBot 需要 Go 1.21+。
- 你**不能**自动获得平台凭证（Discord Token、Telegram Token、QQ AppSecret、飞书 AppSecret 等），必须让用户提供或使用目标机器已有环境变量。

**安全规则**

- 不要打印、提交、回显任何 token、AppSecret、cookie。
- 不要把凭证写进仓库；只写入目标机器上的 `.env` 或环境变量。
- 不要在没有用户确认时覆盖已有插件目录；安装器默认拒绝覆盖，只有 `--force` 才覆盖。
- 不要强制 push、重写 git 历史或把服务直接暴露到公网。

## 1. 确认目标 bot

读取仓库根目录的 `manifest.json`，用 `bots[].id` 确认目标框架。当前支持：

| id | 框架 | 类型 |
|---|---|---|
| `koishi` | Koishi | 插件 |
| `yunzai` | Yunzai / Miao-Yunzai | 插件 |
| `nonebot2` | NoneBot2 | 插件 |
| `qq-official` | QQ 官方机器人（botpy） | 独立应用 |
| `mirai` | Mirai | 插件 |
| `zerobot` | ZeroBot | 独立应用 |
| `discordjs` | Discord.js | 独立应用 |
| `telegram` | Telegram（grammY） | 独立应用 |
| `feishu` | 飞书 / Lark | 独立应用 |
| `wechat` | 微信（Wechaty） | 独立应用 |

### DeepSeek Harness（dsh）

如果用户要求的是 DeepSeek Harness 插件，不要走 `scripts/install.mjs`，改用：

```bash
cd integrations/deepseek-harness
npm install
node setup.mjs --profile web
```

`setup.mjs` 会安装与当前 dsh 版本匹配的 `@deepseek-ai/dsh-mcp-client`，并把 `mcp-music-hear` 条目追加到 profile 的 `cordis.patch.yml`。

dsh 只桥接 MCP 的 Tools 能力，暴露的工具名是：

- `mcp__music__analyze_music`（参数：`file_path`，可选 `lrc_path`）
- `mcp__music__music_analyzer_health`
- `mcp__music__music_analyzer_start`（参数：可选 `port`）

如果分析服务不可用，先调用 `mcp__music__music_analyzer_start`，再调用 `analyze_music`。

桌面版 profile 由 Electron 应用管理，不能直接用 `dsh plugin` 安装。让用户在 dsh 插件管理器中安装匹配版本的 `@deepseek-ai/dsh-mcp-client`，然后执行：

```bash
node setup.mjs --profile desktop --no-client-install
```

### Trae IDE 插件

如果用户要求“让 Trae 能听音乐”或安装 Trae 插件，使用仓库根目录的 `trae-plugin/`：

```bash
node trae-plugin/setup.mjs
```

它会写入项目级 `.trae/mcp.json`，保留已有 MCP server，并备份原文件。之后需要重启 Trae 或重新加载工作区，再新开对话。

工具名（可能带 Trae 的 server 前缀）：

- `analyze_music`（参数：`file_path`，可选 `lrc_path`）
- `music_analyzer_health`

这个插件是自包含的，直接分析本地文件，不依赖 HTTP 服务。WAV/SILK 不需要 ffmpeg；MP3/OGG/FLAC 等需要本机 ffmpeg。

如果 `.trae/mcp.json` 是只读的，把生成的配置交给用户，让其在 Trae 的 MCP 设置中手动添加：

```json
{
  "mcpServers": {
    "music-hear": {
      "command": "node",
      "args": ["<仓库绝对路径>/trae-plugin/server/main.mjs"]
    }
  }
}
```

如果用户没有说明，先问：

1. 目标是哪个 bot / 框架？
2. bot 的根目录或插件目录是什么？
3. 分析服务跑在本机还是另一台机器？

## 2. 获取代码

```bash
git clone https://github.com/asIrPt/music-hear.git
cd music-hear
```

Private 仓库需要使用用户提供的凭据。不要执行 `git config --global` 写入 token，也不要让 token 出现在命令输出中。

## 3. 启动分析服务

优先使用 Docker：

```bash
docker compose up -d
curl http://127.0.0.1:8787/health
```

没有 Docker 时：

```bash
cd integrations/server
npm install
node server.mjs
```

服务默认监听 `127.0.0.1:8787`。健康检查应返回：

```json
{"ok":true,"version":"0.1.2","ffmpeg":true}
```

如果 `ffmpeg:false`，只能分析 WAV / SILK；需要其他格式时先安装 ffmpeg。

## 4. 安装适配器

先 dry-run 确认计划：

```bash
node scripts/install.mjs --bot <id> --bot-dir <目标目录> --dry-run
```

确认无误后执行：

```bash
node scripts/install.mjs --bot <id> --bot-dir <目标目录>
```

常用参数：

| 参数 | 说明 |
|---|---|
| `--bot <id>` | 必填，见上表 |
| `--bot-dir <path>` | 必填，bot 根目录或插件目录 |
| `--endpoint <url>` | 分析服务地址，默认 `http://127.0.0.1:8787/analyze` |
| `--dry-run` | 只打印计划，不写文件、不装依赖 |
| `--no-deps` | 跳过 npm/pip/go/gradle 安装 |
| `--no-server` | 不检查、不启动分析服务 |
| `--force` | 允许覆盖已存在的目标文件/目录 |
| `--help` | 显示帮助 |

安装器行为：

1. 按 manifest 复制适配器到目标目录。
2. 按需安装依赖（npm / pip / go / gradle）。
3. 检查分析服务；本机服务未启动时会尝试安装依赖并后台启动。
4. 写入 `<目标>/.env.music-hear`，内容为 `MUSIC_ANALYZER_URL=...`（已存在则不覆盖）。
5. 输出 JSON 结果，便于 AI 解析。

示例：

```bash
# NoneBot2
node scripts/install.mjs --bot nonebot2 --bot-dir /opt/mybot

# Koishi
node scripts/install.mjs --bot koishi --bot-dir /opt/koishi

# Discord 独立应用
node scripts/install.mjs --bot discordjs --bot-dir /opt/bots
```

## 5. 配置凭证

安装器不会写入任何平台凭证。按 `manifest.json` 中对应 bot 的 `env` 字段，让用户提供：

- Discord：`DISCORD_TOKEN`
- Telegram：`TELEGRAM_BOT_TOKEN`
- QQ 官方：`QQ_BOT_APPID` / `QQ_BOT_SECRET`
- 飞书：`FEISHU_APP_ID` / `FEISHU_APP_SECRET`
- 微信：`WECHATY_PUPPET`（以及对应 puppet 的配置）

写入目标机器已有的 `.env` 或系统环境变量；不要把凭证发到聊天里，也不要提交。

## 6. 重启并验证

按 manifest 的 `restart` / `run` 字段操作：

- 插件型：重启对应 bot。
- 独立应用：在安装目录执行 `npm start` / `python main.py` / `go run .` 等。
- Mirai：把构建出的 jar 放入 Mirai Console 的 `plugins` 并重启。

验证：

1. 分析服务 `/health` 返回 `ok:true`。
2. bot 启动日志无插件加载错误。
3. 发送一条语音/音频，并输入对应指令（如 `听歌`），bot 返回调性、情感等摘要。

## 7. 安装器输出约定

成功时输出：

```json
{
  "ok": true,
  "version": "0.1.2",
  "bot": "nonebot2",
  "target": "/opt/mybot/plugins/music_hear.py",
  "endpoint": "http://127.0.0.1:8787/analyze",
  "dependencies": "installed",
  "server": { "healthy": true, "started": false, "ffmpeg": true },
  "warnings": [],
  "nextSteps": []
}
```

失败时输出 `{"ok":false,"error":"..."}` 并以非 0 退出。

## 8. 排查

- `ffmpeg:false`：安装 ffmpeg，或设置 `FFMPEG_PATH` 后重启服务。
- SILK 音调不对：尝试 `SILK_SAMPLE_RATE=16000` 或 `24000`。
- 端口被占用：设置 `PORT` 或 `MUSIC_ANALYZER_URL`。
- 插件未加载：确认目标目录确实在 bot 的插件搜索路径中；NoneBot 可能需要调整 `plugin_dirs`。
- 覆盖失败：确认目标路径后加 `--force`，或先备份。
- Mirai / ZeroBot 构建失败：检查 JDK/Gradle/Go 版本，或按 README 手动构建。

## 9. 版本

本文件对应 `0.1.2`。升级后先看根目录 `VERSION` 与 `manifest.json` 的 `version` 字段。

# music-hear

> 让 AI 听懂音乐：把音频转成调性、旋律、和声、音色、节奏、情感与歌词对齐的结构化结果。
>
> 当前版本：**0.1.2**

`music-hear` 由一个纯 JavaScript 分析内核、一个通用 HTTP 分析服务，以及 10 个 bot 适配器组成。浏览器里可以直接试听分析，bot 里可以统一调用 HTTP 服务。

## 能力

- **音高**：逐帧基频、音名、八度、音分偏差、音域、主导音
- **调性**：12 音级色谱 + Krumhansl-Schmuckler 轮廓，输出大小调、置信度与候选
- **音色**：频谱质心、滚降、平坦度、带宽、频谱通量、过零率、谐波能量比、奇偶谐波比
- **旋律走向**：音高轮廓、级进/跳进比例、音程分布、音符密度
- **和声走向**：和弦识别、罗马数字进行（如 `I → V → vi → IV`）、调内/变化音比例
- **节奏与力度**：BPM、起音密度、节奏规整度、渐强/渐弱
- **情感推断**：愉悦度、唤醒度、紧张度、温暖度，以及欢快明亮/温柔抒情/忧郁感伤等倾向
- **歌词对齐**：解析 LRC，逐句对齐旋律、和弦、响度
- **格式支持**：WAV、SILK（QQ/微信语音）内置解码；MP3/OGG/FLAC/M4A/AMR 等通过 ffmpeg

## 仓库结构

```text
music-hear/
├─ music-analyzer.js        # 纯 JS 分析内核（浏览器 / Node 均可）
├─ index.html               # 浏览器测试台
├─ package.json             # 分析内核包定义
├─ AGENTS.md                # 给 AI 编码代理的安装说明
├─ manifest.json            # 机器可读的 bot 安装清单
├─ scripts/install.mjs      # 一键安装器
├─ trae-plugin/             # Trae IDE 自包含 MCP 插件
├─ Dockerfile               # 分析服务镜像
├─ docker-compose.yml       # 一键启动分析服务
├─ VERSION                  # 仓库版本（0.1.2）
└─ integrations/
   ├─ server/               # 通用 HTTP 分析服务 + CLI
   ├─ deepseek-harness/     # DeepSeek Harness MCP 插件
   ├─ koishi/               # Koishi 插件
   ├─ yunzai/               # Yunzai / Miao-Yunzai 插件
   ├─ nonebot2/             # NoneBot2 插件
   ├─ qq-official/          # QQ 官方机器人（botpy）
   ├─ mirai/                # Mirai Kotlin 插件工程
   ├─ zerobot/              # ZeroBot Go 工程
   ├─ discordjs/            # Discord.js
   ├─ telegram/             # Telegram（grammY）
   ├─ feishu/               # 飞书 / Lark
   └─ wechat/               # 微信（Wechaty）
```

## 环境要求

| 组件 | 要求 |
|---|---|
| 分析内核 / 浏览器测试台 | Node.js 18+（推荐 20/24）、现代浏览器 |
| 通用服务 | Node.js 18+ |
| Python 适配器 | Python 3.10+ |
| Mirai 适配器 | JDK 17+、Gradle 8+ |
| ZeroBot 适配器 | Go 1.21+ |
| 非 WAV/SILK 音频 | ffmpeg |

## 一键安装（AI / 脚本）

如果目标是一个已有的 bot，推荐用安装器完成：

```powershell
# 先预览
node scripts/install.mjs --bot nonebot2 --bot-dir C:\mybot\plugins --dry-run

# 确认后执行
node scripts/install.mjs --bot nonebot2 --bot-dir C:\mybot\plugins
```

支持的 `--bot`：

| id | 框架 |
|---|---|
| `koishi` | Koishi |
| `yunzai` | Yunzai / Miao-Yunzai |
| `nonebot2` | NoneBot2 |
| `qq-official` | QQ 官方机器人（botpy） |
| `mirai` | Mirai |
| `zerobot` | ZeroBot |
| `discordjs` | Discord.js |
| `telegram` | Telegram（grammY） |
| `feishu` | 飞书 / Lark |
| `wechat` | 微信（Wechaty） |

安装器会：

1. 按 `manifest.json` 复制适配器到目标目录
2. 安装 npm / pip / go / gradle 依赖
3. 检查分析服务；本机未启动时自动安装服务依赖并后台启动
4. 写入 `.env.music-hear`（`MUSIC_ANALYZER_URL`）
5. 输出 JSON，方便 AI 或脚本解析

对 AI 可以只说：

> 把 `asIrPt/music-hear` 安装到我的 NoneBot，插件目录是 `C:\mybot\plugins`。

AI 读取 [AGENTS.md](AGENTS.md) 和 [manifest.json](manifest.json) 后即可按步骤执行。仓库目前是私有，外部 AI 需要只读权限；平台 token 仍需你提供，不会被写入仓库。

### Docker 启动分析服务

```powershell
docker compose up -d
curl.exe http://127.0.0.1:8787/health
```

镜像内置 ffmpeg 和 `silk-wasm`，MP3 / OGG / WAV / SILK 都可以直接分析。

### DeepSeek Harness（dsh）插件

`integrations/deepseek-harness` 是一个标准 MCP server，通过 dsh 官方的 `@deepseek-ai/dsh-mcp-client` 接入。安装：

```powershell
cd integrations/deepseek-harness
npm install
node setup.mjs --profile web
```

`setup.mjs` 会：

- 自动安装与当前 dsh 版本匹配的 `@deepseek-ai/dsh-mcp-client`
- 在 `~/.dsh/profiles/web/cordis.patch.yml` 追加 `mcp-music-hear` 配置
- 输出 dsh 中可用的工具名

可用工具：

| 工具 | 作用 |
|---|---|
| `mcp__music__analyze_music` | 分析本地音频，参数 `file_path`、可选 `lrc_path` |
| `mcp__music__music_analyzer_health` | 检查分析服务 |
| `mcp__music__music_analyzer_start` | 在本机后台启动分析服务 |

然后在 dsh 里直接说：

> 用 `mcp__music__analyze_music` 分析 `D:/music/song.mp3`，顺便看看情感。

如果分析服务未启动，先调用 `mcp__music__music_analyzer_start`，或运行 `docker compose up -d`。

桌面版 dsh 的 profile 由 Electron 应用管理，CLI 不能直接安装插件。请先在 dsh 插件管理器中安装与 dsh 版本匹配的 `@deepseek-ai/dsh-mcp-client`，然后执行：

```powershell
node setup.mjs --profile desktop --no-client-install
```

### Trae IDE 插件

`trae-plugin/` 是一个自包含的 Trae MCP 插件：

- `.trae-plugin/plugin.json`：插件清单
- `.mcp.json`：MCP server 定义
- `skills/music-hear/SKILL.md`：给 Trae 的使用说明
- `server/`：内置分析内核、WAV/SILK 解码，无需启动 HTTP 服务
- `server/vendor/silk-wasm/`：内置 SILK 解码器

在仓库根目录执行：

```powershell
node trae-plugin/setup.mjs
```

它会写入 `.trae/mcp.json`（项目级 MCP 配置），已有的其他 MCP server 会保留，并自动备份原文件。然后重启 Trae 或重新加载工作区，新开对话即可使用。

工具：

- `analyze_music`：参数 `file_path`，可选 `lrc_path`
- `music_analyzer_health`：检查 ffmpeg / Node 状态

Trae 可能会给工具名加 server 前缀，例如 `music-hear_analyze_music`。

如果只想手动配置，在 Trae 的 MCP 设置里添加：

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

把这个仓库分享给别人后，对方只需克隆、运行 `node trae-plugin/setup.mjs`，就能在自己的 Trae 里使用。`trae-plugin/` 也可以作为插件包提交到 Trae 插件市场；官方市场发布需要走 Trae 的插件渠道。

修改分析内核或服务端逻辑后，运行 `node trae-plugin/build.mjs` 重新生成 `trae-plugin/server` 下的自包含文件。

> WAV 和 SILK 不需要 ffmpeg；MP3/OGG/FLAC 等需要本机安装 ffmpeg。分析完全本地完成。

## 快速开始

### 1. 浏览器测试台

在仓库根目录启动一个静态服务器：

```powershell
python -m http.server 5173
```

然后打开 <http://localhost:5173/>，拖入音频即可；也可以同时拖入 `.lrc` 歌词。

> 不要直接双击 `index.html`，浏览器会拦截 ES Module。需要用 http 服务器打开。

### 2. 启动通用分析服务

```powershell
cd integrations/server
npm install
node server.mjs
```

默认监听 `http://127.0.0.1:8787`。健康检查：

```powershell
curl.exe http://127.0.0.1:8787/health
```

预期：

```json
{"ok":true,"version":"0.1.2","ffmpeg":true}
```

`ffmpeg:false` 只影响 MP3/OGG 等格式，WAV 和 SILK 仍可正常分析。

### 3. 安装 ffmpeg（可选）

需要分析 MP3 / OGG / FLAC / M4A / AMR 时安装：

```powershell
# Windows
winget install --id Gyan.FFmpeg -e

# macOS
brew install ffmpeg

# Ubuntu / Debian
sudo apt install ffmpeg
```

如果 ffmpeg 不在 PATH，可显式指定：

```powershell
$env:FFMPEG_PATH = "C:\path\to\ffmpeg.exe"
node server.mjs
```

### 4. 命令行分析

```powershell
cd integrations/server
node analyze.mjs song.mp3 --lrc song.lrc
```

输出为 JSON，包含 `text` 摘要与 `result` 结构。

## HTTP API

### `GET /health`

```json
{"ok":true,"version":"0.1.2","ffmpeg":true}
```

### `POST /analyze`

请求体：

```json
{
  "audioBase64": "....",
  "filename": "song.mp3",
  "lrc": "[00:12.34]第一句\n[00:16.20]第二句",
  "options": {
    "frameSize": 4096,
    "hopSize": 2048
  }
}
```

| 字段 | 必填 | 说明 |
|---|---|---|
| `audioBase64` | 是 | 音频的 Base64 |
| `filename` | 否 | 用于判断格式，SILK/WAV 会按内容检测 |
| `lrc` | 否 | LRC 文本，传入后自动做歌词对齐 |
| `options` | 否 | 分析参数，通常不用改 |

响应：

```json
{
  "ok": true,
  "text": "《song.mp3》 3:12\n调性：C 大调（置信度 62%）...",
  "result": {
    "file": "song.mp3",
    "durationSec": 192.4,
    "key": { "name": "C 大调", "confidence": 0.62, "candidates": [] },
    "pitch": {},
    "timbre": {},
    "melody": {},
    "harmony": { "progression": ["I", "V", "vi", "IV"] },
    "rhythm": {},
    "dynamics": {},
    "emotion": {},
    "loudness": {},
    "lyrics": null
  }
}
```

`text` 适合直接发到聊天窗口；`result` 适合交给 LLM 或进一步处理。

### Node 调用示例

```js
import { readFile } from 'node:fs/promises';

const audio = await readFile('song.mp3');
const response = await fetch('http://127.0.0.1:8787/analyze', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    audioBase64: audio.toString('base64'),
    filename: 'song.mp3',
  }),
});
const data = await response.json();
console.log(data.text);
```

## 分析内核用法

### 浏览器：分析 AudioBuffer

```js
import { analyzeAudioBuffer, parseLRC, alignLyrics } from './music-analyzer.js';

const audioContext = new AudioContext();
const buffer = await audioContext.decodeAudioData(await file.arrayBuffer());
const result = analyzeAudioBuffer(buffer);

const lrc = parseLRC(lrcText);
const aligned = alignLyrics(result, lrc);
console.log(result.key.name, result.emotion.primary, aligned.lines);
```

### Node：分析 PCM

```js
import { analyzeChannelData } from './music-analyzer.js';

// pcm 为单声道 Float32Array，sampleRate 为采样率
const result = analyzeChannelData(pcm, sampleRate, {
  frameSize: 4096,
  hopSize: 2048,
});
```

### 实时麦克风（浏览器）

```js
import { RealtimeAnalyzer } from './music-analyzer.js';

const rt = new RealtimeAnalyzer({
  fps: 30,
  onFrame: (frame) => {
    console.log(frame.pitch?.full, frame.timbre.centroid, frame.key?.name);
  },
});

await rt.startMicrophone();
// rt.stop();
```

## Bot 适配

所有适配器都只负责「接收音频 → 调用 HTTP 服务 → 回复文本」，因此需要先启动 `integrations/server`。

优先使用上面的 `scripts/install.mjs` 自动安装；下面的手动步骤用于排查、定制或安装器不覆盖的情况。

通用环境变量：

```powershell
$env:MUSIC_ANALYZER_URL = "http://127.0.0.1:8787/analyze"
```

### Koishi

目录：`integrations/koishi`

```powershell
cd integrations/koishi
npm install
```

把该目录作为本地插件加载到 Koishi，或复制到 Koishi 的插件目录。指令：

```text
听歌              （附带语音/音频文件）
听歌 <音频直链>
```

支持 `audio` / `file` 消息元素，也支持回复带音频的消息。

### Yunzai / Miao-Yunzai

目录：`integrations/yunzai`

把 `music-hear.js` 放到：

```text
Yunzai/plugins/music-hear/music-hear.js
```

重启 Yunzai 后使用：

```text
#听歌
#听歌 <音频直链>
```

该版本按 ESM 编写，路径 `../../lib/plugins/plugin.js` 假设插件位于 `plugins/music-hear/` 子目录。不同 Yunzai 分支的附件字段可能不同，URL 方式最稳定。

### NoneBot2

目录：`integrations/nonebot2`

```powershell
cd integrations/nonebot2
pip install -r requirements.txt
```

把 `music_hear.py` 放入 NoneBot 插件目录后重启。使用：

```text
发送/回复一条语音后发送「听歌」
听歌 <音频直链>
```

适配 OneBot v11 的 `record` / `file` 消息段。如果协议端不提供 `url`，需要先由协议端或额外逻辑转成可下载地址。

### QQ 官方机器人（botpy）

目录：`integrations/qq-official`

```powershell
cd integrations/qq-official
pip install -r requirements.txt
$env:QQ_BOT_APPID = "..."
$env:QQ_BOT_SECRET = "..."
python main.py
```

上传音频附件，或发送音频直链。botpy 的频道/群聊/单聊事件名随版本略有差异，代码中已用兼容写法；如你的版本回调名不同，按官方文档调整。

### Mirai

目录：`integrations/mirai`

```powershell
cd integrations/mirai
gradle buildPlugin
```

将 `build/mirai/` 下的插件 jar 放入 Mirai Console 的 `plugins` 目录。指令：

```text
听歌
听歌 <音频直链>
```

需要 JDK 17+。`Voice.url` 的可用性取决于 Mirai 版本；如果拿不到语音直链，使用 URL 方式最稳。

### ZeroBot

目录：`integrations/zerobot`

```powershell
cd integrations/zerobot
go mod tidy
go run .
```

指令同上。如果 `go.mod` 中 ZeroBot 版本与你的环境不匹配，按 `go mod tidy` 的结果调整。

### Discord.js

目录：`integrations/discordjs`

```powershell
cd integrations/discordjs
npm install
$env:DISCORD_TOKEN = "..."
npm start
```

需要在 Discord Developer Portal 开启 **Message Content Intent**。指令：

```text
!听歌              （附带音频文件，或回复一条音频）
!听歌 <音频URL>
```

### Telegram（grammY）

目录：`integrations/telegram`

```powershell
cd integrations/telegram
npm install
$env:TELEGRAM_BOT_TOKEN = "..."
npm start
```

用法：

```text
/hear              （回复一条语音/音频）
听歌 <音频URL>
```

Telegram Bot API 下载文件上限约 20MB；语音通常是 OGG/Opus，需要 ffmpeg。

### 飞书 / Lark

目录：`integrations/feishu`

```powershell
cd integrations/feishu
pip install -r requirements.txt
$env:FEISHU_APP_ID = "..."
$env:FEISHU_APP_SECRET = "..."
python feishu_bot.py
```

使用 WebSocket 长连接接收事件，无需公网回调地址。需要在飞书开放平台：

- 开启长连接事件订阅
- 订阅 `im.message.receive_v1`
- 开通 `im:message`、`im:resource` 权限

群内 @机器人 发送语音/音频，或发送 `听歌 <音频URL>`。

### 微信（Wechaty）

目录：`integrations/wechat`

```powershell
cd integrations/wechat
npm install
npm install wechaty-puppet-wechat4u
$env:WECHATY_PUPPET = "wechaty-puppet-wechat4u"
npm start
```

扫码登录后，收到的语音会自动分析；也可以发送 `听歌 <音频URL>`。Wechaty 需要可用的 puppet，不同微信协议的稳定性差异较大。

## 格式支持说明

| 格式 | 是否需要 ffmpeg | 备注 |
|---|---|---|
| WAV | 否 | 内置 PCM/float 解码 |
| SILK（QQ/微信语音） | 否 | 内置 `silk-wasm`，按 `#!SILK_V3` 内容检测 |
| MP3 / OGG / FLAC / M4A / AMR | 是 | 由 ffmpeg 解码 |

SILK 默认按 24000Hz 解码（QQ 语音常用）。如果遇到 16000Hz 等特殊样本，可设置：

```powershell
$env:SILK_SAMPLE_RATE = "16000"
```

## 版本

当前仓库版本 **0.1.2**，见根目录 `VERSION`。

- `package.json`（分析内核）：0.1.2
- `integrations/server/package.json`：0.1.2
- Koishi / Discord / Telegram / WeChat 适配器：0.1.2
- Mirai 插件描述：0.1.2
- `integrations/deepseek-harness`：0.1.2
- `trae-plugin`：0.1.2
- `manifest.json` / `AGENTS.md`：0.1.2

## 已知限制

- 情感推断是基于声学特征的启发式结果，不代表听众的真实感受。
- 复音音乐的音高结果是“主导基频”，不是分声部转谱。
- LRC 对齐是逐句时间窗对齐，不是逐字强制对齐。
- SILK 头不携带采样率，默认 24000Hz；特殊样本需要手动指定。
- 分析服务是单进程同步计算，个人 bot 够用；高并发建议多实例或加队列。
- 服务默认只监听 `127.0.0.1`。如果要暴露到公网，请加认证、限流和反向代理。
- Mirai / ZeroBot 适配器在本机没有对应构建环境，未做实际编译验证；构建时如遇 SDK 版本差异，按错误提示微调依赖版本。

## License

MIT

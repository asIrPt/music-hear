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
   ├─ asr/                  # 本地 Vosk ASR 服务（歌词识别）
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

### 本地 ASR + 歌词对齐

```powershell
node integrations/asr/setup.mjs --start
```

安装器会创建 Python venv、安装 Vosk、下载中文小模型（约 42MB，放在 `~/.cache/music-hear/asr/`），然后在 `http://127.0.0.1:8790` 启动 ASR 服务。

- `GET /health`：检查模型与服务
- `POST /transcribe`：音频 Base64 → 带时间戳的识别段落

分析服务默认读取 `ASR_URL=http://127.0.0.1:8790/transcribe`。所有 bot 和 MCP 插件默认发送 `asr: true`：没有 LRC 时自动识别歌词，并按句对齐旋律、和弦和响度。

> Vosk 是轻量离线语音模型，对唱歌的识别误差较大，结果只适合做参考或生成初稿；需要更高准确率可以替换成 Whisper / FunASR。

### DeepSeek Harness（dsh）插件

目标运行时：**DeepSeek Harness 应用 0.2.2-rc.5**（以 `DeepSeek Harness.exe` 的 FileVersion 为准，不看 `dsh --version` 或 web profile 的版本）。该版本内置 `@deepseek-ai/dsh-mcp-manager`，MCP 服务器通过 Settings → MCP 管理 的 `config.servers` 配置，**不要修改 `cordis.patch.yml`**。

```powershell
cd integrations/deepseek-harness
npm install
node setup.mjs
```

`setup.mjs` 会打印 `music-hear` 的 MCP 管理器配置（`transport / command / args / env / enabled`），也可以通过 `--out mcp-music-hear.json` 导出 JSON。

在 dsh 中打开 **Settings → MCP 管理**，添加服务器：

| 字段 | 值 |
|---|---|
| 名称 | `music-hear` |
| transport | `stdio` |
| command | `node` |
| args | `<仓库绝对路径>/integrations/deepseek-harness/server.mjs` |
| env | `MUSIC_ANALYZER_URL`、`ASR_URL` |

工具名形如：

- `mcp__music-hear__analyze_music`
- `mcp__music-hear__music_analyzer_health`
- `mcp__music-hear__music_analyzer_start`

`analyze_music` 支持 `file_path`、可选 `lrc_path`、`asr`（默认 true）、`asr_url`。没有 LRC 时会自动调用 ASR 生成歌词并对齐。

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

- `analyze_music`：参数 `file_path`，可选 `lrc_path`、`asr`（默认 true）、`asr_url`
- `music_analyzer_health`：检查 ffmpeg / Node 状态

ASR 服务启动后，插件会在没有 LRC 时自动识别歌词并逐句对齐；未启动时仍会返回音乐分析，只是没有歌词。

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

所有适配器都只负责「接收音频 → 调用 HTTP 服务 → 回复文本」，因此需要先启动 `integrations/server`。所有 bot 默认发送 `asr: true`：没有 LRC 时会尝试调用本地 ASR 生成歌词；ASR 未启动则自动退回纯音乐分析。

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
- `integrations/asr`：0.1.2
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

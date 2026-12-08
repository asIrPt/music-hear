#!/usr/bin/env node
/**
 * 为当前仓库写入 Trae 项目级 MCP 配置（.trae/mcp.json），让 Trae 自动加载 music-hear 插件。
 *
 * 用法：
 *   node trae-plugin/setup.mjs
 *   node trae-plugin/setup.mjs --print
 *   node trae-plugin/setup.mjs --out C:\path\to\mcp.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const SERVER_PATH = path.join(HERE, 'server', 'main.mjs').replace(/\\/g, '/');
const DEFAULT_OUT = path.join(REPO_ROOT, '.trae', 'mcp.json');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (!item.startsWith('--')) {
      args._.push(item);
      continue;
    }
    const key = item.slice(2);
    if (['print', 'force', 'help'].includes(key)) args[key] = true;
    else args[key] = argv[++i];
  }
  return args;
}

function printJson(value) {
  console.log(JSON.stringify(value, null, 2));
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`music-hear Trae 插件安装器

用法：
  node trae-plugin/setup.mjs [--out <mcp.json>] [--print] [--force]

默认写入：${DEFAULT_OUT}
--print      只打印配置，不写文件
--out <path> 写入指定文件
--force      覆盖已存在的同名 server 配置（默认会更新）
`);
  process.exit(0);
}

const outPath = args.out ? path.resolve(args.out) : DEFAULT_OUT;
const serverConfig = {
  command: 'node',
  args: [SERVER_PATH],
};
const fullConfig = {
  mcpServers: {
    'music-hear': serverConfig,
  },
};

if (args.print) {
  printJson(fullConfig);
  process.exit(0);
}

for (const required of ['main.mjs', 'analyze-core.mjs', 'music-analyzer.js']) {
  const file = path.join(HERE, 'server', required);
  if (!fs.existsSync(file)) {
    printJson({ ok: false, error: `缺少 ${file}，请先运行 node trae-plugin/build.mjs` });
    process.exit(1);
  }
}

let existing = {};
if (fs.existsSync(outPath)) {
  try {
    const raw = fs.readFileSync(outPath, 'utf8').replace(/^\uFEFF/, '').trim();
    existing = raw ? JSON.parse(raw) : {};
  } catch (err) {
    printJson({ ok: false, error: `现有配置不是合法 JSON：${outPath}，请先手动检查` });
    process.exit(1);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(outPath, `${outPath}.bak-${stamp}`);
}

const merged = {
  ...existing,
  mcpServers: {
    ...(existing.mcpServers || {}),
    'music-hear': serverConfig,
  },
};

try {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
} catch (err) {
  printJson({
    ok: false,
    error: `写入失败：${err.message}`,
    config: merged,
    hint: '可直接把上面的 config 手动加入 Trae 的 MCP 设置',
  });
  process.exit(1);
}

printJson({
  ok: true,
  out: outPath,
  server: SERVER_PATH,
  mcpServer: 'music-hear',
  nextSteps: [
    '重启 Trae，或在 Trae 中重新加载当前工作区',
    '新开一个对话，让 Trae 列出 music-hear 工具',
    '对 Trae 说：分析 D:/music/song.mp3 的调性和情感',
  ],
  notes: [
    'WAV / SILK 不需要 ffmpeg；MP3 / OGG / FLAC 等需要本机安装 ffmpeg',
    '分析完全在本地完成，音频不会上传',
  ],
});

#!/usr/bin/env node
/**
 * 把 music-hear 注册为 DeepSeek Harness (dsh) 的 MCP 插件。
 *
 * 用法：
 *   node setup.mjs --profile desktop
 *   node setup.mjs --profile web --endpoint http://127.0.0.1:8787/analyze
 *   node setup.mjs --patch C:\path\to\cordis.patch.yml
 *
 * 行为：
 *   1. 安装 MCP server 依赖（@modelcontextprotocol/sdk、zod）
 *   2. 在 profile 的 cordis.patch.yml 中追加 @deepseek-ai/dsh-mcp-client 条目
 *   3. 如 profile 中缺少 dsh-mcp-client，尝试用 dsh plugin add 安装
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = path.join(HERE, 'server.mjs').replace(/\\/g, '/');
const PACKAGE_VERSION = '0.1.2';

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (!item.startsWith('--')) {
      args._.push(item);
      continue;
    }
    const key = item.slice(2);
    if (['dry-run', 'no-client-install', 'help'].includes(key)) args[key] = true;
    else args[key] = argv[++i];
  }
  return args;
}

function printJson(value) {
  console.log(JSON.stringify(value, null, 2));
}

function fail(message) {
  printJson({ ok: false, error: message });
  process.exit(1);
}

function printHelp() {
  console.log(`music-hear DeepSeek Harness 插件安装器 v${PACKAGE_VERSION}

用法：
  node setup.mjs [--profile desktop|web] [--patch <cordis.patch.yml>]
                 [--endpoint <url>] [--dry-run] [--no-client-install]

选项：
  --profile <name>         dsh profile，默认 desktop
  --patch <path>           直接指定要修改的 patch 文件（优先于 --profile）
  --endpoint <url>         分析服务地址，默认 http://127.0.0.1:8787/analyze
  --dry-run                只打印将写入的 YAML，不修改文件
  --no-client-install      不自动安装 @deepseek-ai/dsh-mcp-client
  --help                   显示帮助
`);
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  printHelp();
  process.exit(0);
}

const dshHome = path.join(os.homedir(), '.dsh');
const profile = args.profile || 'desktop';
const profileDir = path.join(dshHome, 'profiles', profile);
const patchPath = args.patch
  ? path.resolve(args.patch)
  : path.join(profileDir, 'cordis.patch.yml');
const endpoint = args.endpoint || 'http://127.0.0.1:8787/analyze';

if (!fs.existsSync(SERVER_PATH)) fail(`MCP server 不存在：${SERVER_PATH}`);
if (!args.patch && !fs.existsSync(profileDir)) {
  fail(`dsh profile 不存在：${profileDir}。请先用 dsh --profile ${profile} 初始化，或使用 --patch`);
}

const yamlBlock = `- insert:
    - id: mcp-music-hear
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: music
        transport: stdio
        command: node
        args:
          - "${SERVER_PATH.replace(/"/g, '\\"')}"
        env:
          MUSIC_ANALYZER_URL: "${endpoint.replace(/"/g, '\\"')}"
`;

if (args['dry-run']) {
  printJson({
    ok: true,
    dryRun: true,
    version: PACKAGE_VERSION,
    profile,
    patch: patchPath,
    server: SERVER_PATH,
    endpoint,
    yaml: yamlBlock,
  });
  process.exit(0);
}

function run(command, commandArgs, cwd) {
  const name = process.platform === 'win32' && command === 'npm' ? 'npm.cmd' : command;
  const result = spawnSync(name, commandArgs, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} 退出码 ${result.status}`);
}

function getDshVersion() {
  const dshCmd = process.platform === 'win32' ? 'dsh.cmd' : 'dsh';
  const result = spawnSync(dshCmd, ['--version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) return null;
  return (result.stdout || '').trim().split(/\s+/)[0] || null;
}

function ensureMcpDeps() {
  const marker = path.join(HERE, 'node_modules', '@modelcontextprotocol', 'sdk');
  if (fs.existsSync(marker)) return false;
  run('npm', ['install', '--no-audit', '--no-fund'], HERE);
  return true;
}

function ensureClient() {
  const clientPath = path.join(profileDir, 'node_modules', '@deepseek-ai', 'dsh-mcp-client');
  const dshVersion = getDshVersion();
  const spec = dshVersion
    ? `@deepseek-ai/dsh-mcp-client@${dshVersion}`
    : '@deepseek-ai/dsh-mcp-client';

  if (fs.existsSync(clientPath)) {
    return { installed: false, existing: true, skipped: false, spec, dshVersion };
  }
  if (args['no-client-install']) {
    return { installed: false, existing: false, skipped: true, spec, dshVersion };
  }

  const dshCmd = process.platform === 'win32' ? 'dsh.cmd' : 'dsh';
  const result = spawnSync(
    dshCmd,
    ['plugin', '--profile', profile, 'add', spec],
    { stdio: 'inherit', shell: process.platform === 'win32' },
  );
  if (result.error || result.status !== 0) {
    if (profile === 'desktop') {
      throw new Error(
        `desktop profile 由 Electron 应用管理，无法通过 CLI 安装 ${spec}。请在 dsh 插件管理器中安装它，然后重新运行：node setup.mjs --profile desktop --no-client-install`,
      );
    }
    throw new Error(
      `安装 ${spec} 失败，请手动运行：dsh plugin --profile ${profile} add ${spec}`,
    );
  }
  return { installed: true, existing: false, skipped: false, spec, dshVersion };
}

function appendPatch() {
  fs.mkdirSync(path.dirname(patchPath), { recursive: true });
  const existing = fs.existsSync(patchPath) ? fs.readFileSync(patchPath, 'utf8') : '';
  if (existing.includes('mcp-music-hear') || existing.includes('serverName: music')) {
    return { added: false, reason: '已经存在 mcp-music-hear 配置' };
  }

  if (existing) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(patchPath, `${patchPath}.bak-${stamp}`);
  }

  const prefix = existing && !existing.endsWith('\n') ? '\n' : '';
  fs.writeFileSync(patchPath, `${existing}${prefix}${yamlBlock}`, 'utf8');
  return { added: true };
}

try {
  const installedDeps = ensureMcpDeps();
  const client = ensureClient();
  const patchResult = appendPatch();

  const nextSteps = [
    '重启 dsh（或等待 patch 热重载）',
    '让 dsh 分析音频：调用 mcp__music__analyze_music，参数 file_path 为音频绝对路径',
    '如果分析服务未启动，先调用 mcp__music__music_analyzer_start',
  ];
  if (client.skipped) {
    nextSteps.unshift(`请先安装 ${client.spec}，再重启 dsh`);
  }

  printJson({
    ok: true,
    version: PACKAGE_VERSION,
    profile,
    patch: patchPath,
    server: SERVER_PATH,
    endpoint,
    dshVersion: client.dshVersion,
    clientSpec: client.spec,
    dependenciesInstalled: installedDeps,
    clientInstalled: client.installed,
    clientExisting: client.existing,
    clientSkipped: client.skipped,
    patchUpdated: patchResult.added,
    patchNote: patchResult.reason || null,
    toolNames: [
      'mcp__music__analyze_music',
      'mcp__music__music_analyzer_health',
      'mcp__music__music_analyzer_start',
    ],
    nextSteps,
  });
} catch (err) {
  fail(err && err.message ? err.message : String(err));
}

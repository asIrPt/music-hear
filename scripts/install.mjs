#!/usr/bin/env node
/**
 * music-hear 自动安装器
 *
 * 用法：
 *   node scripts/install.mjs --bot <id> --bot-dir <path> [options]
 *
 * 示例：
 *   node scripts/install.mjs --bot nonebot2 --bot-dir /opt/mybot/plugins
 *   node scripts/install.mjs --bot koishi --bot-dir /opt/koishi
 *   node scripts/install.mjs --bot discordjs --bot-dir /opt/bots --dry-run
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, 'manifest.json'), 'utf8'));

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (!item.startsWith('--')) {
      args._.push(item);
      continue;
    }
    const key = item.slice(2);
    if (['dry-run', 'no-deps', 'no-server', 'force', 'help'].includes(key)) {
      args[key] = true;
    } else {
      args[key] = argv[++i];
    }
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
  console.log(`music-hear 安装器 v${manifest.version}

用法：
  node scripts/install.mjs --bot <id> --bot-dir <path> [options]

支持的 bot：
${manifest.bots.map((bot) => `  ${bot.id.padEnd(14)} ${bot.name}`).join('\n')}

选项：
  --endpoint <url>   分析服务地址（默认 ${manifest.service.endpoint}）
  --dry-run          只打印计划，不写文件、不装依赖
  --no-deps          跳过依赖安装
  --no-server        不检查、不启动分析服务
  --force            允许覆盖已存在的目标
  --help             显示帮助
`);
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  printHelp();
  process.exit(0);
}

const botId = args.bot || args._[0];
const botDirArg = args['bot-dir'] || args._[1];

if (!botId) fail(`缺少 --bot，可用：${manifest.bots.map((bot) => bot.id).join(', ')}`);
const bot = manifest.bots.find((item) => item.id === botId);
if (!bot) fail(`未知 bot：${botId}，可用：${manifest.bots.map((item) => item.id).join(', ')}`);
if (!botDirArg) fail('缺少 --bot-dir');

const botDir = path.resolve(botDirArg);
if (!fs.existsSync(botDir) || !fs.statSync(botDir).isDirectory()) {
  fail(`目标 bot 目录不存在或不是目录：${botDir}`);
}

const endpoint = args.endpoint || manifest.service.endpoint;
const healthUrl = args.health
  || (endpoint.endsWith('/analyze')
    ? `${endpoint.slice(0, -'/analyze'.length)}/health`
    : manifest.service.health);

const sourcePath = path.resolve(repoRoot, bot.source);
const targetPath = path.resolve(botDir, bot.target);
if (targetPath !== botDir && !targetPath.startsWith(`${botDir}${path.sep}`)) {
  fail(`目标路径越界：${targetPath}`);
}
if (!fs.existsSync(sourcePath)) fail(`源文件不存在：${sourcePath}`);

const overwrite = Boolean(args.force);
const envPath = bot.kind === 'plugin'
  ? path.join(botDir, '.env.music-hear')
  : path.join(targetPath, '.env.music-hear');

const nextSteps = [];
if (bot.env && bot.env.length) {
  nextSteps.push(`需要配置环境变量：${bot.env.join(', ')}（不要提交到仓库）`);
}
if (bot.restart) nextSteps.push(bot.restart);
if (bot.run) nextSteps.push(`启动命令：${bot.run}`);
if (bot.commands && bot.commands.length) nextSteps.push(`使用指令：${bot.commands.join(' / ')}`);
if (bot.notes) nextSteps.push(bot.notes);

if (args['dry-run']) {
  printJson({
    ok: true,
    dryRun: true,
    version: manifest.version,
    bot: bot.id,
    target: targetPath,
    endpoint,
    actions: [
      `复制 ${bot.source} -> ${targetPath}`,
      bot.install && bot.install.type !== 'none'
        ? `安装依赖：${bot.install.type}`
        : '无需安装依赖',
      `写入 ${envPath}`,
      args['no-server'] ? '跳过分析服务检查' : `检查分析服务 ${healthUrl}`,
    ],
    commands: bot.commands || [],
    nextSteps,
  });
  process.exit(0);
}

function resolveCommand(command) {
  if (process.platform !== 'win32') return command;
  if (command === 'npm') return 'npm.cmd';
  if (command === 'gradle') return 'gradle.bat';
  return command;
}

function runCommand(command, commandArgs, cwd) {
  const resolved = resolveCommand(command);
  const result = spawnSync(resolved, commandArgs, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} 执行失败（退出码 ${result.status}）`);
  }
}

function commandExists(command) {
  const versionArgs = command === 'go' ? ['version'] : ['--version'];
  const result = spawnSync(resolveCommand(command), versionArgs, { stdio: 'ignore' });
  return result.status === 0;
}

function detectPython() {
  const candidates = process.platform === 'win32'
    ? [['py', ['-3']], ['python', []], ['python3', []]]
    : [['python3', []], ['python', []]];

  for (const [command, prefix] of candidates) {
    const result = spawnSync(command, [...prefix, '--version'], { stdio: 'ignore' });
    if (result.status === 0) return { command, prefix };
  }
  return null;
}

function copyAdapter() {
  if (fs.existsSync(targetPath) && !overwrite) {
    throw new Error(`目标已存在：${targetPath}。确认覆盖请加 --force`);
  }
  if (fs.existsSync(targetPath)) {
    fs.rmSync(targetPath, { recursive: true, force: true });
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  if (bot.copy === 'file') {
    fs.copyFileSync(sourcePath, targetPath);
  } else {
    fs.cpSync(sourcePath, targetPath, { recursive: true, force: true });
  }
}

function installDependencies(warnings) {
  const install = bot.install || { type: 'none' };
  if (args['no-deps'] || install.type === 'none') return 'skipped';

  switch (install.type) {
    case 'npm': {
      const cwd = install.cwd === 'source' ? sourcePath : targetPath;
      runCommand('npm', ['install', '--no-audit', '--no-fund'], cwd);
      return 'installed';
    }
    case 'pip': {
      const python = detectPython();
      if (!python) {
        warnings.push('未找到 Python，跳过 pip 安装；请手动安装 requirements.txt');
        return 'skipped';
      }
      const requirements = path.resolve(repoRoot, install.requirements);
      if (!fs.existsSync(requirements)) throw new Error(`requirements 不存在：${requirements}`);
      const cwd = fs.existsSync(targetPath) && fs.statSync(targetPath).isDirectory()
        ? targetPath
        : botDir;
      runCommand(
        python.command,
        [...python.prefix, '-m', 'pip', 'install', '-r', requirements],
        cwd,
      );
      return 'installed';
    }
    case 'go': {
      if (!commandExists('go')) {
        warnings.push('未找到 Go，跳过 go mod tidy');
        return 'skipped';
      }
      runCommand('go', ['mod', 'tidy'], targetPath);
      return 'installed';
    }
    case 'gradle': {
      if (!commandExists('gradle')) {
        warnings.push('未找到 Gradle，跳过构建；需手动执行 gradle buildPlugin');
        return 'skipped';
      }
      runCommand('gradle', ['buildPlugin'], targetPath);
      const jarDir = path.join(targetPath, 'build', 'mirai');
      const jars = fs.existsSync(jarDir)
        ? fs.readdirSync(jarDir).filter((name) => name.endsWith('.jar'))
        : [];
      if (!jars.length) {
        warnings.push(`未找到 Mirai 构建产物：${jarDir}`);
        return 'partial';
      }
      const artifactDir = path.join(botDir, install.artifactTarget || 'plugins');
      fs.mkdirSync(artifactDir, { recursive: true });
      for (const jar of jars) {
        fs.copyFileSync(path.join(jarDir, jar), path.join(artifactDir, jar));
      }
      return 'installed';
    }
    default: {
      warnings.push(`未知依赖类型：${install.type}`);
      return 'skipped';
    }
  }
}

function writeEnv(warnings) {
  if (fs.existsSync(envPath) && !overwrite) {
    warnings.push(`${envPath} 已存在，未覆盖`);
    return;
  }
  fs.mkdirSync(path.dirname(envPath), { recursive: true });
  fs.writeFileSync(envPath, `MUSIC_ANALYZER_URL=${endpoint}\n`, 'utf8');
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function checkHealth(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function ensureServerDeps(serverDir) {
  const marker = path.join(serverDir, 'node_modules', 'silk-wasm');
  if (fs.existsSync(marker)) return;
  console.log('[install] 安装分析服务依赖...');
  runCommand('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], serverDir);
}

function startServer(serverDir, url) {
  const logDir = path.join(repoRoot, '.music-hear');
  fs.mkdirSync(logDir, { recursive: true });
  const logPath = path.join(logDir, 'server.log');
  const logFd = fs.openSync(logPath, 'a');
  const port = new URL(url).port || String(manifest.service.port || 8787);

  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: serverDir,
    env: { ...process.env, HOST: '127.0.0.1', PORT: port },
    detached: true,
    stdio: ['ignore', logFd, logFd],
  });
  child.unref();
  fs.closeSync(logFd);
  fs.writeFileSync(path.join(logDir, 'server.pid'), String(child.pid), 'utf8');
}

async function ensureServer(warnings) {
  const result = { endpoint, healthy: false, started: false, version: null, ffmpeg: null };
  if (args['no-server']) return result;

  let health = await checkHealth(healthUrl);
  if (health && health.ok) {
    result.healthy = true;
    result.version = health.version || null;
    result.ffmpeg = health.ffmpeg ?? null;
    return result;
  }

  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(endpoint);
  if (!isLocal) {
    warnings.push('分析服务不可用，且 endpoint 不是本机地址；请先启动远程服务');
    return result;
  }

  const serverDir = path.join(repoRoot, manifest.service.directory);
  try {
    ensureServerDeps(serverDir);
    startServer(serverDir, healthUrl);
    result.started = true;
    for (let i = 0; i < 30; i++) {
      await delay(500);
      health = await checkHealth(healthUrl);
      if (health && health.ok) break;
    }
    if (health && health.ok) {
      result.healthy = true;
      result.version = health.version || null;
      result.ffmpeg = health.ffmpeg ?? null;
    } else {
      warnings.push(`分析服务未就绪，查看日志：${path.join(repoRoot, '.music-hear', 'server.log')}`);
    }
  } catch (err) {
    warnings.push(`分析服务启动失败：${err.message}`);
  }
  return result;
}

async function main() {
  const warnings = [];

  copyAdapter();
  const dependencies = installDependencies(warnings);
  writeEnv(warnings);
  const server = await ensureServer(warnings);

  if (server.healthy && server.ffmpeg === false) {
    warnings.push('ffmpeg 不可用：当前只能分析 WAV / SILK，需要 MP3/OGG 等请安装 ffmpeg');
  }

  const finalSteps = [];
  if (!server.healthy) {
    finalSteps.push('启动分析服务：docker compose up -d，或 cd integrations/server && node server.mjs');
  }
  finalSteps.push(...nextSteps);

  printJson({
    ok: true,
    version: manifest.version,
    bot: bot.id,
    target: targetPath,
    endpoint,
    dependencies,
    server,
    warnings,
    nextSteps: finalSteps,
  });
}

main().catch((err) => fail(err && err.message ? err.message : String(err)));

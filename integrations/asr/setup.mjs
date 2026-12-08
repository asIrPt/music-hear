#!/usr/bin/env node
/**
 * 安装并启动 Vosk ASR 服务。
 *
 * 用法：
 *   node integrations/asr/setup.mjs            # 安装依赖和模型
 *   node integrations/asr/setup.mjs --start    # 安装后后台启动
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');
const VENV = path.join(HERE, '.venv');
const IS_WIN = process.platform === 'win32';
const PYTHON = IS_WIN ? path.join(VENV, 'Scripts', 'python.exe') : path.join(VENV, 'bin', 'python');
const MODEL_NAME = 'vosk-model-small-cn-0.22';
const MODEL_ROOT = path.join(os.homedir(), '.cache', 'music-hear', 'asr');
const MODEL_DIR = path.join(MODEL_ROOT, MODEL_NAME);
const MODEL_URL = process.env.ASR_MODEL_URL || `https://alphacephei.com/vosk/models/${MODEL_NAME}.zip`;

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (!item.startsWith('--')) {
      args._.push(item);
      continue;
    }
    const key = item.slice(2);
    if (['start', 'skip-model', 'help'].includes(key)) args[key] = true;
    else args[key] = argv[++i];
  }
  return args;
}

function printJson(value) {
  console.log(JSON.stringify(value, null, 2));
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Vosk ASR 安装器

用法：
  node integrations/asr/setup.mjs [--start] [--skip-model]

--start       安装完成后后台启动 ASR 服务
--skip-model  跳过模型下载
`);
  process.exit(0);
}

function run(command, commandArgs, cwd) {
  const result = spawnSync(command, commandArgs, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} 退出码 ${result.status}`);
}

function detectPython() {
  const candidates = IS_WIN
    ? [['py', ['-3.11']], ['py', ['-3']], ['python', []]]
    : [['python3', []], ['python', []]];
  for (const [command, prefix] of candidates) {
    const result = spawnSync(command, [...prefix, '--version'], { encoding: 'utf8' });
    if (result.status === 0) return { command, prefix };
  }
  return null;
}

function hasModel() {
  return fs.existsSync(path.join(MODEL_DIR, 'am', 'final.mdl'));
}

async function checkHealth() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const response = await fetch('http://127.0.0.1:8790/health', { signal: controller.signal });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const python = detectPython();
  if (!python) throw new Error('未找到 Python 3.9+，请先安装 Python 3.11');

  if (!fs.existsSync(PYTHON)) {
    run(python.command, [...python.prefix, '-m', 'venv', VENV], HERE);
  }
  run(PYTHON, ['-m', 'pip', 'install', '-q', '-r', path.join(HERE, 'requirements.txt')], HERE);

  if (!args['skip-model'] && !hasModel()) {
    fs.mkdirSync(MODEL_ROOT, { recursive: true });
    run(PYTHON, [path.join(HERE, 'download_model.py'), MODEL_URL, MODEL_ROOT], HERE);
  }

  let started = false;
  let health = await checkHealth();
  if (!health && args.start) {
    const logDir = path.join(REPO_ROOT, '.music-hear');
    fs.mkdirSync(logDir, { recursive: true });
    const logPath = path.join(logDir, 'asr.log');
    const logFd = fs.openSync(logPath, 'a');
    const child = spawn(PYTHON, [path.join(HERE, 'asr_server.py')], {
      cwd: HERE,
      env: {
        ...process.env,
        VOSK_MODEL_PATH: MODEL_DIR,
        ASR_HOST: '127.0.0.1',
        ASR_PORT: '8790',
      },
      detached: true,
      stdio: ['ignore', logFd, logFd],
    });
    child.unref();
    fs.closeSync(logFd);
    fs.writeFileSync(path.join(logDir, 'asr.pid'), String(child.pid), 'utf8');
    started = true;
    for (let i = 0; i < 40; i++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      health = await checkHealth();
      if (health) break;
    }
  }

  printJson({
    ok: true,
    python: `${python.command} ${python.prefix.join(' ')}`.trim(),
    venv: VENV,
    model: MODEL_DIR,
    modelReady: hasModel(),
    started,
    health,
    startCommand: `"${PYTHON}" "${path.join(HERE, 'asr_server.py')}"`,
    nextSteps: [
      '启动 ASR：node integrations/asr/setup.mjs --start（或直接运行 startCommand）',
      '分析服务需要设置 ASR_URL=http://127.0.0.1:8790/transcribe（默认值即为此）',
      'Vosk 是轻量离线模型，对唱歌的识别会有误差，结果仅作参考',
    ],
  });
}

main().catch((err) => {
  printJson({ ok: false, error: err && err.message ? err.message : String(err) });
  process.exit(1);
});

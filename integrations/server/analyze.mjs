#!/usr/bin/env node
/**
 * 命令行入口：不经过 HTTP，直接把分析结果输出为 JSON。
 *
 * 用法：
 *   node analyze.mjs <音频文件> [--lrc 歌词.lrc]
 */
import { readFile } from 'node:fs/promises';
import { analyzeBuffer, buildSummary } from './analyze-core.mjs';

const args = process.argv.slice(2);
let input = null;
let lrcPath = null;

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--lrc') {
    lrcPath = args[++i];
  } else if (!args[i].startsWith('--')) {
    input = args[i];
  }
}

if (!input) {
  console.error('用法: node analyze.mjs <音频文件> [--lrc 歌词.lrc]');
  process.exit(1);
}

try {
  const buffer = await readFile(input);
  const lrc = lrcPath ? await readFile(lrcPath, 'utf8') : '';
  const { analysis, alignment } = await analyzeBuffer({ buffer, filename: input, lrc });
  const filename = input.split(/[\\/]/).pop() || 'audio';
  const summary = buildSummary(analysis, alignment, filename);
  console.log(JSON.stringify({ ok: true, ...summary }, null, 2));
} catch (err) {
  console.error(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }));
  process.exit(1);
}

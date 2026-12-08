// 由 trae-plugin/build.mjs 生成，请勿直接编辑
/**
 * 通用分析服务核心：音频解码 + 音乐分析 + 结果精简。
 *
 * 支持：
 *   - WAV（PCM 8/16/24/32bit、float32，多声道自动混合），无需 ffmpeg
 *   - SILK（QQ/微信语音），内置 silk-wasm 解码，无需 ffmpeg
 *   - 其它格式（mp3/ogg/flac/m4a/amr...）通过 ffmpeg 解码
 *
 * 所有 bot 适配器都只依赖 HTTP 服务，因此不同语言/框架共用同一套分析逻辑。
 */
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import silkWasm from './vendor/silk-wasm/lib/index.cjs';
import {
  analyzeChannelData,
  parseLRC,
  alignLyrics,
  NOTE_NAMES,
} from './music-analyzer.js';

const { decode: decodeSilk, isSilk } = silkWasm;

const execFileAsync = promisify(execFile);

const DEFAULT_FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';

/** 检查 ffmpeg 是否可用 */
export async function hasFfmpeg(ffmpegPath = DEFAULT_FFMPEG) {
  try {
    await execFileAsync(ffmpegPath, ['-version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * 解码 WAV（PCM/float）。不依赖 ffmpeg，方便本地和容器快速启动。
 * @param {Buffer} buffer
 * @returns {{pcm: Float32Array, sampleRate: number}}
 */
export function decodeWav(buffer) {
  if (!buffer || buffer.length < 44) throw new Error('WAV 文件过短');
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('不是有效的 WAV 文件');
  }

  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  let offset = 12;
  let fmt = null;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ') {
      fmt = {
        format: view.getUint16(body, true),
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bitsPerSample: view.getUint16(body + 14, true),
      };
    } else if (id === 'data') {
      dataOffset = body;
      dataSize = Math.min(size, buffer.length - body);
      break;
    }
    offset = body + size + (size % 2);
  }

  if (!fmt || dataOffset < 0) throw new Error('WAV 缺少 fmt/data 块');
  const { format, channels, sampleRate, bitsPerSample } = fmt;
  if (!(channels > 0) || !(sampleRate > 0)) throw new Error('WAV 声道或采样率无效');
  if (format !== 1 && format !== 3 && format !== 0xfffe) throw new Error('不支持的 WAV 编码格式');

  const bytesPerSample = bitsPerSample >> 3;
  if (!bytesPerSample) throw new Error('不支持的 WAV 位深');
  const frameSize = bytesPerSample * channels;
  const frames = Math.floor(dataSize / frameSize);
  const pcm = new Float32Array(frames);

  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      const p = dataOffset + i * frameSize + ch * bytesPerSample;
      let value = 0;
      if (format === 3 && bitsPerSample === 32) {
        value = view.getFloat32(p, true);
      } else if (bitsPerSample === 16) {
        value = view.getInt16(p, true) / 32768;
      } else if (bitsPerSample === 24) {
        let x = view.getUint8(p) | (view.getUint8(p + 1) << 8) | (view.getUint8(p + 2) << 16);
        if (x & 0x800000) x |= 0xff000000;
        value = x / 8388608;
      } else if (bitsPerSample === 32) {
        value = view.getInt32(p, true) / 2147483648;
      } else if (bitsPerSample === 8) {
        value = (view.getUint8(p) - 128) / 128;
      } else {
        throw new Error(`不支持的 WAV 位深：${bitsPerSample}`);
      }
      sum += value;
    }
    pcm[i] = sum / channels;
  }

  return { pcm, sampleRate };
}

function pcm16ToFloat32(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const frames = Math.floor(bytes.byteLength / 2);
  const pcm = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    pcm[i] = view.getInt16(i * 2, true) / 32768;
  }
  return pcm;
}

/**
 * 解码 QQ / 微信 SILK 语音。
 * SILK 头里不保存采样率，QQ 语音通常为 24000Hz，可用 SILK_SAMPLE_RATE 覆盖。
 */
async function decodeSilkAudio(buffer) {
  const sampleRate = Number(process.env.SILK_SAMPLE_RATE || 24000);
  try {
    const { data } = await decodeSilk(buffer, sampleRate);
    return { pcm: pcm16ToFloat32(data), sampleRate };
  } catch (err) {
    throw new Error(`SILK 解码失败：${err && err.message ? err.message : err}`);
  }
}

async function decodeWithFfmpeg(inputPath, ffmpegPath = DEFAULT_FFMPEG) {
  const outPath = path.join(os.tmpdir(), `ma-out-${randomUUID()}.f32`);
  try {
    await execFileAsync(
      ffmpegPath,
      ['-v', 'error', '-y', '-i', inputPath, '-ac', '1', '-ar', '44100', '-f', 'f32le', outPath],
      { timeout: 180000, maxBuffer: 8 * 1024 * 1024 },
    );
    const raw = await readFile(outPath);
    const length = raw.length - (raw.length % 4);
    const copy = raw.buffer.slice(raw.byteOffset, raw.byteOffset + length);
    return { pcm: new Float32Array(copy), sampleRate: 44100 };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw new Error('当前音频格式需要 ffmpeg 解码，请安装 ffmpeg 或先转换为 WAV');
    }
    throw err;
  } finally {
    await unlink(outPath).catch(() => {});
  }
}

/**
 * 分析一段音频 Buffer。
 * @param {object} input
 * @param {Buffer} input.buffer
 * @param {string} [input.filename] 用于判断扩展名
 * @param {string} [input.lrc] 可选 LRC 文本
 * @param {object} [input.options] 分析参数（frameSize/hopSize/minFrequency/maxFrequency）
 */
export async function analyzeBuffer({ buffer, filename = 'audio.bin', lrc = '', options = {} }) {
  if (!buffer || !buffer.length) throw new Error('音频为空');

  const ext = (path.extname(filename) || '.bin').replace(/[^.\w]/g, '').slice(0, 10) || '.bin';
  const inputPath = path.join(os.tmpdir(), `ma-in-${randomUUID()}${ext}`);
  await writeFile(inputPath, buffer);

  try {
    let decoded;
    if (isSilk(buffer)) {
      decoded = await decodeSilkAudio(buffer);
    } else {
      // 先尝试按 WAV 解析（扩展名不可靠时也能工作），失败再交给 ffmpeg
      try {
        decoded = decodeWav(buffer);
      } catch {
        decoded = await decodeWithFfmpeg(inputPath);
      }
    }

    const analysisOptions = { frameSize: 4096, hopSize: 2048 };
    for (const key of ['frameSize', 'hopSize', 'minFrequency', 'maxFrequency']) {
      if (options && options[key] != null) analysisOptions[key] = options[key];
    }

    const analysis = analyzeChannelData(decoded.pcm, decoded.sampleRate, analysisOptions);
    const alignment = lrc && String(lrc).trim() ? alignLyrics(analysis, parseLRC(lrc)) : null;
    return { analysis, alignment };
  } finally {
    await unlink(inputPath).catch(() => {});
  }
}

function fmtDuration(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function buildText(result) {
  const lines = [`《${result.file}》 ${fmtDuration(result.durationSec)}`];
  if (result.key) {
    lines.push(`调性：${result.key.name}（置信度 ${Math.round(result.key.confidence * 100)}%）`);
  }
  if (result.rhythm.bpm) {
    lines.push(`速度：${result.rhythm.tempoLabel} · 约 ${Math.round(result.rhythm.bpm)} BPM`);
  }
  if (result.melody.noteCount > 0) {
    const leap = result.melody.intervals.leapRatio;
    lines.push(`旋律：${result.melody.contour.direction}${leap > 0.35 ? '，跳进较多' : '，以级进为主'}`);
  }
  if (result.harmony.progression.length) {
    lines.push(`和声：${result.harmony.progression.slice(0, 10).join(' → ')}`);
  }
  if (result.timbre.labels) {
    const parts = [result.timbre.labels.brightness, result.timbre.labels.harmonicity].filter(Boolean);
    if (parts.length) lines.push(`音色：${parts.join('，')}`);
  }
  const d = result.emotion.dimensions;
  lines.push(
    `情感：${result.emotion.primary}（愉悦 ${d.valence} / 唤醒 ${d.arousal} / 紧张 ${d.tension} / 温暖 ${d.warmth}）`,
  );
  if (result.lyrics) {
    lines.push(
      `歌词：${result.lyrics.lineCount} 句，${Math.round(result.lyrics.matchedLineRatio * 100)}% 匹配到旋律`,
    );
  }
  return lines.join('\n');
}

/**
 * 把完整分析结果压缩成适合 bot/LLM 使用的 JSON。
 */
export function buildSummary(analysis, alignment, filename = 'audio') {
  const num = (value, digits = 3) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);
  const p = analysis.pitch;
  const t = analysis.timbre;
  const m = analysis.melody;
  const h = analysis.harmony;
  const rh = analysis.rhythm;
  const dy = analysis.dynamics;
  const em = analysis.emotion;

  const result = {
    file: filename,
    durationSec: num(analysis.duration, 1),
    sampleRate: analysis.sampleRate,
    key: analysis.key
      ? {
          name: analysis.key.name,
          confidence: num(analysis.key.confidence),
          candidates: analysis.key.candidates.map((c) => ({ name: c.name, score: num(c.score) })),
        }
      : null,
    chroma: Object.fromEntries(NOTE_NAMES.map((name, i) => [name, num(analysis.chroma[i])])),
    pitch: {
      medianHz: num(p.medianFrequency, 1),
      meanHz: num(p.meanFrequency, 1),
      range: p.range.lowest && p.range.highest
        ? { low: p.range.lowest.full, high: p.range.highest.full, semitones: p.range.semitones }
        : null,
      voicedRatio: num(p.voicedRatio),
      topNotes: p.notes.slice(0, 8).map((note) => ({
        note: note.note,
        ratio: num(note.ratio),
        seconds: num(note.duration, 1),
      })),
    },
    timbre: {
      centroidHz: Math.round(t.centroid),
      rolloffHz: Math.round(t.rolloff),
      flatness: num(t.flatness, 4),
      harmonicRatio: num(t.harmonicRatio),
      oddEvenRatio: num(t.oddEvenRatio, 2),
      harmonicCount: Math.round(t.harmonicCount),
      scores: t.scores,
      labels: t.labels,
    },
    melody: {
      noteCount: m.noteCount,
      notesPerSecond: num(m.notesPerSecond, 2),
      averageNoteDuration: num(m.averageNoteDuration, 2),
      contour: {
        direction: m.contour.direction,
        changeSemitones: num(m.contour.changeSemitones, 1),
      },
      intervals: {
        stepRatio: num(m.intervals.stepRatio),
        leapRatio: num(m.intervals.leapRatio),
        meanAbsSemitones: num(m.intervals.meanAbsSemitones, 2),
      },
      range: m.range,
    },
    harmony: {
      progression: h.progression.slice(0, 48),
      topChords: h.topChords.slice(0, 8).map((chord) => ({
        symbol: chord.symbol,
        roman: chord.roman,
        ratio: num(chord.ratio),
      })),
      transitions: h.transitions,
      majorTriadRatio: num(h.majorTriadRatio),
      minorTriadRatio: num(h.minorTriadRatio),
      diatonicRatio: h.chords.length ? num(h.diatonicRatio) : null,
      chromaticRatio: num(h.chromaticRatio),
      changeRatePerMinute: num(h.changeRatePerMinute, 1),
    },
    rhythm: {
      bpm: rh.bpm ? Math.round(rh.bpm) : null,
      bpmConfidence: num(rh.bpmConfidence, 2),
      tempoLabel: rh.tempoLabel,
      onsetRate: num(rh.onsetRate, 2),
      regularity: num(rh.regularity, 2),
    },
    dynamics: {
      trendLabel: dy.trendLabel,
      trendDb: num(dy.trendDb, 1),
      variabilityDb: num(dy.variabilityDb, 1),
    },
    emotion: {
      primary: em.primary,
      dimensions: em.dimensions,
      labels: em.labels,
      summary: em.summary,
    },
    loudness: {
      rmsDb: num(analysis.loudness.rmsDb, 1),
      peakDb: num(analysis.loudness.peakDb, 1),
      dynamicRangeDb: num(analysis.loudness.dynamicRangeDb, 1),
    },
    lyrics: alignment
      ? {
          title: alignment.meta.ti || null,
          artist: alignment.meta.ar || null,
          lineCount: alignment.lineCount,
          matchedLineRatio: num(alignment.noteLineRatio),
          lines: alignment.lines.map((line) => ({
            time: num(line.time, 2),
            endTime: num(line.endTime, 2),
            text: line.text,
            noteCount: line.noteCount,
            medianNote: line.medianNote,
            range: line.range,
            direction: line.contour.direction,
            chords: line.chords,
            loudnessDb: num(line.loudnessDb, 1),
            noteSequence: line.noteSequence,
          })),
        }
      : null,
  };

  return { text: buildText(result), result };
}

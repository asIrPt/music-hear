/**
 * Yunzai-Bot / Miao-Yunzai 插件：分析语音/音频/视频。
 *
 * 安装：把本文件放到 Yunzai 的 plugins 目录下（例如 plugins/music-hear/music-hear.js）。
 * 前置：启动 integrations/server 的 HTTP 服务。
 *
 * 指令：
 *   #听歌              （附带语音/音频/视频）
 *   #听歌 <音频/视频直链>
 */
import plugin from '../../lib/plugins/plugin.js';

const ENDPOINT = process.env.MUSIC_ANALYZER_URL || 'http://127.0.0.1:8787/analyze';

function filenameFromUrl(url) {
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() || '') || 'audio.mp3';
  } catch {
    return 'audio.mp3';
  }
}

function findAudioUrl(e, text) {
  const direct = (text || '').match(/https?:\/\/\S+/i);
  if (direct) return direct[0];

  const msg = e.msg || '';
  const cq = /\[CQ:(?:record|audio|video|file)[^\]]*?(?:url|file)=([^,\]]+)/i.exec(msg);
  if (cq && /^https?:\/\//i.test(cq[1])) return cq[1];

  if (e.video && e.video.url) return e.video.url;
  if (e.file && e.file.url) return e.file.url;
  if (e.audio && e.audio.url) return e.audio.url;
  return null;
}

async function download(url) {
  if (typeof fetch !== 'function') throw new Error('当前 Node 版本不支持 fetch，请升级到 Node 18+');
  const response = await fetch(url);
  if (!response.ok) throw new Error(`下载音频失败：HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function analyze(buffer, filename) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      audioBase64: buffer.toString('base64'),
      filename,
      asr: true,
    }),
  });
  const data = await response.json();
  if (!data.ok) throw new Error(data.error || '分析服务返回异常');
  return data.text;
}

export class MusicHear extends plugin {
  constructor() {
    super({
      name: '听歌分析',
      dsc: '分析音频/视频的调性、旋律、和声、节奏与情感',
      event: 'message',
      priority: 5000,
      rule: [{ reg: '^#听歌', fnc: 'handle' }],
    });
  }

  async handle() {
    const text = (this.e.msg || '').replace(/^#听歌\s*/, '').trim();
    const url = findAudioUrl(this.e, text);

    if (!url) {
      return this.reply('请发送语音/音频/视频，或使用「#听歌 <音频/视频直链>」');
    }

    try {
      const buffer = await download(url);
      const textResult = await analyze(buffer, filenameFromUrl(url));
      return this.reply(textResult);
    } catch (err) {
      logger.error(`[music-hear] ${err && err.message ? err.message : err}`);
      return this.reply(`分析失败：${(err && err.message) || err}`);
    }
  }
}

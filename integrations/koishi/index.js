/**
 * Koishi 插件：分析用户发送的语音/音频/视频，返回调性、旋律、和声、节奏与情感。
 *
 * 前置：先启动 integrations/server 的 HTTP 服务。
 * 用法：把本文件夹复制到 Koishi 的 node_modules 或插件目录，或直接作为本地插件加载。
 *
 * 指令：
 *   听歌              （附带语音/音频/视频文件）
 *   听歌 <音频/视频直链>
 */
const DEFAULT_ENDPOINT = 'http://127.0.0.1:8787/analyze';

function endpointOf(config) {
  return (config && config.endpoint) || process.env.MUSIC_ANALYZER_URL || DEFAULT_ENDPOINT;
}

function filenameFromUrl(url) {
  try {
    const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || '');
    return name || 'audio.mp3';
  } catch {
    return 'audio.mp3';
  }
}

function findAudio(session, text) {
  const direct = (text || '').match(/https?:\/\/\S+/i);
  if (direct) return { url: direct[0], filename: filenameFromUrl(direct[0]) };

  const elements =
    (session.event && session.event.message && session.event.message.elements) ||
    session.elements ||
    [];

  for (const element of elements) {
    if (!element || !element.attrs) continue;
    if (element.type !== 'audio' && element.type !== 'video' && element.type !== 'file') continue;
    const src = element.attrs.src || element.attrs.url;
    if (src) {
      return {
        url: src,
        filename: element.attrs.filename || element.attrs.title || filenameFromUrl(src),
      };
    }
  }
  return null;
}

async function download(url, ctx) {
  if (ctx.http && typeof ctx.http.get === 'function') {
    const data = await ctx.http.get(url, { responseType: 'arraybuffer' });
    if (Buffer.isBuffer(data)) return data;
    if (data instanceof ArrayBuffer) return Buffer.from(data);
    if (data && data.buffer) return Buffer.from(data.buffer);
  }
  if (typeof fetch === 'function') {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`下载音频失败：HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }
  throw new Error('当前运行环境不支持下载音频');
}

async function callAnalyzer(ctx, endpoint, buffer, filename) {
  const payload = {
    audioBase64: buffer.toString('base64'),
    filename,
    asr: true,
  };

  if (ctx.http && typeof ctx.http.post === 'function') {
    return ctx.http.post(endpoint, payload, { timeout: 180000 });
  }
  if (typeof fetch === 'function') {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return response.json();
  }
  throw new Error('当前运行环境不支持 HTTP 请求');
}

module.exports = {
  name: 'music-hear',
  apply(ctx, config = {}) {
    const endpoint = endpointOf(config);
    const logger = ctx.logger ? ctx.logger('music-hear') : console;

    ctx
      .command('musichear [...target]', '分析音频/视频的调性、旋律、和声与情感')
      .alias('听歌')
      .action(async ({ session }, ...target) => {
        const text = target.join(' ').trim();
        const audio = findAudio(session, text);
        if (!audio) {
          return '请发送语音/音频/视频文件，或使用「听歌 <音频/视频直链>」';
        }

        try {
          const buffer = await download(audio.url, ctx);
          const data = await callAnalyzer(ctx, endpoint, buffer, audio.filename);
          if (!data || !data.ok) {
            return `分析失败：${(data && data.error) || '分析服务返回异常'}`;
          }
          return data.text;
        } catch (err) {
          logger.warn?.(err);
          return `分析失败：${(err && err.message) || err}`;
        }
      });
  },
};

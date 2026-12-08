import base64
import json
import os
import subprocess
import sys
import tempfile
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from vosk import KaldiRecognizer, Model, SetLogLevel

SetLogLevel(-1)


def default_model_path() -> str:
    # 使用 ASCII 路径，避免 Vosk 在中文路径下无法加载模型
    return os.path.expanduser("~/.cache/music-hear/asr/vosk-model-small-cn-0.22")


MODEL_PATH = os.environ.get("VOSK_MODEL_PATH") or default_model_path()
FFMPEG = os.environ.get("FFMPEG_PATH") or "ffmpeg"
HOST = os.environ.get("ASR_HOST", "127.0.0.1")
PORT = int(os.environ.get("ASR_PORT", "8790"))
MAX_AUDIO = 40 * 1024 * 1024

MODEL = None
MODEL_LOCK = threading.Lock()


def get_model():
    global MODEL
    with MODEL_LOCK:
        if MODEL is None:
            if not os.path.isdir(MODEL_PATH):
                raise RuntimeError(
                    f"Vosk 模型不存在：{MODEL_PATH}。请先运行 node integrations/asr/setup.mjs"
                )
            MODEL = Model(MODEL_PATH)
        return MODEL


def join_words(words):
    text = ""
    for item in words:
        word = str(item.get("word", ""))
        if text and word.isascii() and text[-1:].isascii() and text[-1:] not in "，。！？、 ":
            text += " "
        text += word
    return text.strip()


def split_words(words, max_gap=0.7, max_words=14):
    groups = []
    current = []
    for item in words:
        if current and (
            item.get("start", 0) - current[-1].get("end", 0) > max_gap
            or len(current) >= max_words
        ):
            groups.append(current)
            current = []
        current.append(item)
    if current:
        groups.append(current)
    return groups


def make_segment(words):
    if not words:
        return None
    confs = [float(w.get("conf", 0)) for w in words]
    return {
        "start": round(float(words[0].get("start", 0)), 3),
        "end": round(float(words[-1].get("end", 0)), 3),
        "text": join_words(words),
        "confidence": round(sum(confs) / len(confs), 3) if confs else 0,
        "words": [
            {
                "word": w.get("word", ""),
                "start": round(float(w.get("start", 0)), 3),
                "end": round(float(w.get("end", 0)), 3),
                "confidence": round(float(w.get("conf", 0)), 3),
            }
            for w in words
        ],
    }


def transcribe_file(path):
    model = get_model()
    recognizer = KaldiRecognizer(model, 16000)
    recognizer.SetWords(True)

    proc = subprocess.Popen(
        [FFMPEG, "-v", "error", "-i", path, "-f", "s16le", "-ac", "1", "-ar", "16000", "pipe:1"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    segments = []
    try:
        while True:
            data = proc.stdout.read(8000)
            if not data:
                break
            if recognizer.AcceptWaveform(data):
                result = json.loads(recognizer.Result())
                words = result.get("result", [])
                for group in split_words(words):
                    segment = make_segment(group)
                    if segment and segment["text"]:
                        segments.append(segment)
        final = json.loads(recognizer.FinalResult())
        for group in split_words(final.get("result", [])):
            segment = make_segment(group)
            if segment and segment["text"]:
                segments.append(segment)
    finally:
        try:
            proc.stdout.close()
        except Exception:
            pass
        stderr = b""
        try:
            stderr = proc.stderr.read() or b""
        except Exception:
            pass
        proc.wait(timeout=30)
        if proc.returncode not in (0, None) and not segments:
            raise RuntimeError(stderr.decode("utf-8", "ignore")[:500] or "ffmpeg 解码失败")

    segments.sort(key=lambda item: item["start"])
    text = "".join(segment["text"] for segment in segments)
    duration = segments[-1]["end"] if segments else 0
    return {
        "backend": "vosk",
        "model": os.path.basename(MODEL_PATH),
        "language": "zh",
        "duration": round(duration, 3),
        "text": text,
        "segments": segments,
    }


class Handler(BaseHTTPRequestHandler):
    def _send(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "content-type")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.end_headers()

    def do_GET(self):
        if self.path.split("?")[0] != "/health":
            self._send(404, {"ok": False, "error": "Not found"})
            return
        self._send(
            200,
            {
                "ok": True,
                "backend": "vosk",
                "model": os.path.basename(MODEL_PATH),
                "modelPath": MODEL_PATH,
                "loaded": MODEL is not None,
            },
        )

    def do_POST(self):
        if self.path.split("?")[0] != "/transcribe":
            self._send(404, {"ok": False, "error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_AUDIO * 2:
                raise ValueError("请求体为空或过大")
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            audio_b64 = payload.get("audioBase64")
            if not audio_b64:
                raise ValueError("缺少 audioBase64")
            audio = base64.b64decode(audio_b64)
            if not audio:
                raise ValueError("音频为空")
            if len(audio) > MAX_AUDIO:
                raise ValueError("音频过大（上限 40MB）")

            filename = str(payload.get("filename") or "audio.bin")
            ext = os.path.splitext(filename)[1][:10] or ".bin"
            work_dir = tempfile.mkdtemp(prefix="music-hear-asr-")
            input_path = os.path.join(work_dir, f"{uuid.uuid4().hex}{ext}")
            with open(input_path, "wb") as handle:
                handle.write(audio)
            try:
                result = transcribe_file(input_path)
            finally:
                try:
                    os.remove(input_path)
                except OSError:
                    pass
                try:
                    os.rmdir(work_dir)
                except OSError:
                    pass

            self._send(200, {"ok": True, **result})
        except Exception as exc:
            self._send(500, {"ok": False, "error": str(exc)})

    def log_message(self, fmt, *args):
        sys.stderr.write("[asr] " + (fmt % args) + "\n")


def main():
    try:
        get_model()
    except Exception as exc:
        print(f"[asr] 模型加载失败：{exc}", file=sys.stderr)
        sys.exit(1)

    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"[asr] Vosk ASR server on http://{HOST}:{PORT}", file=sys.stderr)
    print(f"[asr] model: {MODEL_PATH}", file=sys.stderr)
    server.serve_forever()


if __name__ == "__main__":
    main()

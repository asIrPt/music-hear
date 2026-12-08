"""下载并解压 Vosk 模型（跨平台，使用 Python 标准库）。"""
import os
import sys
import tempfile
import urllib.request
import zipfile


def main():
    if len(sys.argv) < 3:
        print("usage: download_model.py <url> <destination-dir>", file=sys.stderr)
        sys.exit(1)
    url, destination = sys.argv[1], sys.argv[2]
    os.makedirs(destination, exist_ok=True)
    zip_path = os.path.join(tempfile.gettempdir(), f"vosk-model-{os.getpid()}.zip")
    print(f"download {url}", file=sys.stderr)
    urllib.request.urlretrieve(url, zip_path)
    print(f"extract to {destination}", file=sys.stderr)
    with zipfile.ZipFile(zip_path) as archive:
        archive.extractall(destination)
    os.remove(zip_path)
    print("done", file=sys.stderr)


if __name__ == "__main__":
    main()

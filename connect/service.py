"""Optional local transports. The macOS client owns this process via a pair of pipes."""
import hashlib
import json
import os
from pathlib import Path
import sys
import threading

HERE = Path(__file__).resolve().parent
if __name__ == "__main__":
    sys.path[:0] = [str(HERE), str(HERE.parent / "scripts"), str(HERE.parent / "phone")]


class Service:
    def __init__(self, root, ui):
        self.root, self.ui = root, ui
        self.lan = self.cloud = None
        self.lock = threading.Lock()

    def run(self, req):
        with self.lock:
            action = req.get("action")
            if action in ("lanStart", "lanStop", "lanStatus"):
                if self.lan is None:
                    from lan import LAN
                    self.lan = LAN(self.root, self.ui)
                return self.lan.run(req)
            if action in ("cloudStatus", "cloudSet", "cloudRead", "cloudMerge", "cloudCommit",
                          "libraryStatus", "libraryPause", "libraryRead", "libraryPreview", "libraryCommit"):
                if self.cloud is None:
                    from cloud import Cloud
                    digest = hashlib.sha256(os.fsencode(self.root)).hexdigest()[:20]
                    self.cloud = Cloud(self.root, self.root.parent / (".desk-connect-" + digest))
                return self.cloud.run(req)
            raise ValueError("请重新选择连接方式。")

    def close(self):
        with self.lock:
            if self.lan:
                self.lan.close()


def main():
    os.umask(0o077)
    service = Service(Path(sys.argv[1]), HERE / "ui")
    try:
        for line in sys.stdin.buffer:
            try:
                result = service.run(json.loads(line))
            except (UnicodeError, json.JSONDecodeError):
                result = dict(ok=False, error="无法读取，请检查同步文件是否完整。")
            except ValueError as exc:
                result = dict(ok=False, error=str(exc))
            except Exception:
                result = dict(ok=False, error="连接未完成，请检查网络和文件夹权限。")
            raw = json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            sys.stdout.buffer.write(raw + b"\n")
            sys.stdout.buffer.flush()
    finally:
        service.close()


if __name__ == "__main__":
    main()

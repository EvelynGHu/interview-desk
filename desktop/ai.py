"""Run one explicitly requested preview through the local CLI. Desktop session only."""
import threading
import assistant


class Assistant:
    def __init__(self):
        self.lock = threading.Lock()
        self.active = False

    def cancel(self):
        with self.lock:
            if self.active:
                assistant.cancel(None, None)
        return {"ok": True}

    def ask(self, req):
        with self.lock:
            if self.active:
                raise ValueError("本机助手正在回答上一条提问，请稍后再试。")
            assistant._cancelled = False
            self.active = True
        try:
            return {"ok": True, "body": assistant.ask(req)}
        except assistant.Notice as exc:
            raise ValueError(str(exc)) from None
        except Exception:
            raise ValueError("请检查本机助手的安装和登录状态。") from None
        finally:
            with self.lock:
                self.active = False

#!/usr/bin/env python3
"""One previewed prompt in, one draft out. No interview workspace access or writes."""
import json
import os
from pathlib import Path
import signal
import shutil
import subprocess
import sys
import tempfile

TIMEOUT = 165
_running = None
_cancelled = False
BIN_DIRS = (Path("/opt/homebrew/bin"), Path("/usr/local/bin"), Path.home() / ".local/bin")
APP_DIRS = (Path("/Applications"), Path.home() / "Applications")


class Notice(Exception):
    """Safe text for the local interface. Never show provider logs or error details."""


def executable(provider):
    name = "Codex" if provider == "codex" else "Claude Code"
    key = "INTERVIEW_DESK_" + provider.upper()
    override = os.environ.get(key)
    if override:
        # An invalid explicit override must not silently select a different client.
        path = Path(override)
        if path.is_absolute() and path.is_file() and os.access(path, os.X_OK):
            return str(path)
        raise Notice(f"请把 {key} 设置为 {name} 可执行文件的绝对路径。")
    candidates = []
    if os.name == "nt":
        found = shutil.which(provider + ".exe")
        if found:
            candidates.append(Path(found))
        candidates.append(Path.home() / ".local" / "bin" / (provider + ".exe"))
        # npm installs a .cmd shim. Invoke its packaged executable without cmd.exe.
        npm = Path(os.environ.get("APPDATA", str(Path.home() / "AppData/Roaming"))) / "npm/node_modules/@openai/codex"
        if provider == "codex":
            for vendor in [npm, *(npm / "node_modules/@openai").glob("codex-win32-*")]:
                candidates.extend((vendor / "vendor").glob("*-pc-windows-msvc/codex/codex.exe"))
    if provider == "codex":
        for root in APP_DIRS:
            candidates.extend((
                root / "ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
                root / "Codex.app/Contents/Resources/codex",
            ))
    candidates.extend(d / provider for d in BIN_DIRS)
    for path in candidates:
        if path.is_file() and os.access(path, os.X_OK):
            return str(path)
    raise Notice(f"未找到 {name}，请先安装并登录，或设置 {key}。")


def capabilities(program, work, env):
    """Adapt to differences in CLI options before submitting any user text."""
    def inspect(*args):
        fail_if_cancelled()
        try:
            info = subprocess.run(
                [program, *args], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL, timeout=6, cwd=work, env=env, check=True,
            )
        except (OSError, subprocess.SubprocessError):
            raise Notice("无法检测本机 Codex 的命令选项。请检查安装和版本后重试。")
        return info.stdout.decode("utf-8", errors="replace")

    help_text = inspect("exec", "--help")
    required = ("--ephemeral", "--ignore-user-config", "--sandbox", "--skip-git-repo-check",
                "--disable", "--json")
    features = {
        row.split()[0] for row in inspect("features", "list").splitlines()
        if row.strip() and "removed" not in row
    }
    if (not all(option in help_text for option in required)
            or not {"unified_exec", "shell_tool"} <= features):
        raise Notice("此版本的 Codex 缺少采访台所需的隔离选项，请更新后重试。")
    return help_text, features


def fail_if_cancelled():
    if _cancelled:
        raise Notice("已取消本次请求，原稿没有改动。")


def kill_group(proc):
    if os.name == "nt":
        if proc.poll() is None:
            proc.kill()
        return
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    except PermissionError:
        # macOS may report EPERM if all members already exited.
        if proc.poll() is None:
            proc.kill()


def cancel(signum, frame):
    global _cancelled
    _cancelled = True
    if _running is not None:
        kill_group(_running)


def command(provider, search, work, env):
    if provider == "codex":
        # stdin, never shell arguments, carries the actual prompt.
        program = executable(provider)
        help_text, features = capabilities(program, work, env)
        args = [program, "exec", "--ephemeral", "--ignore-user-config",
                "--skip-git-repo-check", "--sandbox", "read-only"]
        if "--no-subagents" in help_text:
            args.append("--no-subagents")
        else:
            for flag in ("multi_agent", "multi_agent_v2"):
                if flag in features:
                    args.extend(["--disable", flag])
        for feature in ("shell_tool", "unified_exec", "apps", "plugins", "hooks",
                        "browser_use", "view_image", "image_generation",
                        "skill_mcp_dependency_install", "external_agent_memory_import"):
            if feature in features:
                args.extend(["--disable", feature])
        if "skip_host_skill_discovery" in features and "--enable" in help_text:
            args.extend(["--enable", "skip_host_skill_discovery"])
        mode = 'web_search="live"' if search else 'web_search="disabled"'
        return args + ["-c", mode, "-c", "mcp_servers={}", "--json", "-"]
    if provider == "claude":
        if search:
            raise Notice("此处的 Claude Code 只处理你提供的文字。需要查公开资料时请选择 Codex。")
        return [executable(provider), "-p", "--restricted", "--tools", "", "--no-session-persistence",
                "--strict-mcp-config", "--disable-slash-commands", "--output-format", "json"]
    raise Notice("请从列表里选择 Codex 或 Claude Code。")


def failure(provider, logs):
    """Recognize common statuses without revealing raw stderr, local paths or tokens."""
    s = logs.lower()
    name = "Codex" if provider == "codex" else "Claude Code"
    if any(t in s for t in ("not logged in", "not authenticated", "authentication failed",
                            "invalid authentication", "unauthorized", "please log in",
                            "run /login", "run claude auth login", "invalid api key",
                            "token has expired", "401 unauthorized", "login required")):
        return Notice(f"请先在本机登录 {name}，再回到采访台重试。")
    if any(t in s for t in ("rate limit", "rate_limit", "usage limit", "too many requests",
                            "exceeded your quota", "429 ", "out of credits", "credit balance")):
        return Notice(f"{name} 当前的额度或请求次数受限，请稍后再试。")
    if any(t in s for t in ("network error", "error sending request", "failed to connect",
                            "connection refused", "connection reset", "connection error",
                            "timed out", "stream disconnected", "could not resolve", "offline")):
        return Notice(f"暂时连不上 {name}，请检查网络后重试。")
    if any(t in s for t in ("unknown feature", "unexpected argument", "unknown option", "unrecognized option")):
        return Notice(f"本机 {name} 版本与采访台调用方式不兼容，请更新后重试。")
    return Notice(f"{name} 没有返回完整的建议。请检查登录状态或稍后重试，原稿没有改动。")


def parse_result(provider, out, err, code):
    if code != 0:
        raise failure(provider, err + "\n" + out)
    body = ""
    if provider == "codex":
        completed = False
        for line in out.splitlines():
            try:
                event = json.loads(line)
            except ValueError:
                continue
            if not isinstance(event, dict):
                continue
            kind = event.get("type")
            if kind == "error" and event.get("severity") == "warning":
                continue
            if kind in ("turn.failed", "error"):
                raise failure(provider, line + "\n" + err)
            if kind == "turn.completed":
                completed = True
            if kind != "item.completed":
                continue
            item = event.get("item") or {}
            if not isinstance(item, dict):
                continue
            if item.get("type") == "agent_message" and item.get("phase") in (None, "final_answer"):
                body = item.get("text")
        if not completed:
            raise failure(provider, err)
    else:
        try:
            result = json.loads(out)
        except ValueError:
            raise failure(provider, err + "\n" + out)
        if (not isinstance(result, dict) or result.get("is_error")
                or result.get("subtype", "success") != "success"):
            raise failure(provider, err + "\n" + out)
        body = result.get("result")
    if not isinstance(body, str) or not body.strip():
        raise failure(provider, err)
    return body.strip()


def ask(req):
    global _running
    if (not isinstance(req, dict) or req.get("op") != "ask"
            or set(req) - {"op", "provider", "prompt", "search"}):
        raise Notice("无法识别这个请求，请重新选择任务。")
    provider = req.get("provider")
    prompt = req.get("prompt")
    search = req.get("search", False)
    if not isinstance(search, bool):
        raise Notice("请确认是否需要查询公开资料。")
    if not isinstance(prompt, str) or not prompt.strip() or "\x00" in prompt:
        raise Notice("请先填入要交给助手的文字。")
    if len(prompt) > 100000:
        raise Notice("本次材料过长，请缩短到十万字以内。")
    fail_if_cancelled()
    with tempfile.TemporaryDirectory(prefix="interview-ask-") as work:
        # A Homebrew or npm command may invoke Node through /usr/bin/env.
        env = {"HOME": str(Path.home()), "PATH": "/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin",
               "LANG": "zh_CN.UTF-8", "TMPDIR": tempfile.gettempdir()}
        if os.name == "nt":
            env.update({k: os.environ[k] for k in ("USERPROFILE", "SystemRoot", "APPDATA",
                        "LOCALAPPDATA", "TEMP", "TMP", "PATH") if k in os.environ})
        argv = command(provider, search, work, env)
        env["PATH"] += os.pathsep + str(Path(argv[0]).parent)
        fail_if_cancelled()
        proc = subprocess.Popen(argv, cwd=work, env=env, start_new_session=True,
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        _running = proc
        completed_io = False
        try:
            fail_if_cancelled()
            out, err = proc.communicate(input=prompt.encode("utf-8"), timeout=TIMEOUT)
            completed_io = True
        except subprocess.TimeoutExpired:
            raise Notice("请求等待时间过长，已停止。可以缩短材料后再试，原稿没有改动。")
        finally:
            if not completed_io and not _cancelled or proc.poll() is None:
                kill_group(proc)
            proc.wait()
            _running = None
            for stream in (proc.stdin, proc.stdout, proc.stderr):
                if stream is not None:
                    stream.close()
    fail_if_cancelled()
    return parse_result(provider, out.decode("utf-8", "replace"),
                        err.decode("utf-8", "replace"), proc.returncode)


def main():
    signal.signal(signal.SIGTERM, cancel)
    signal.signal(signal.SIGINT, cancel)
    try:
        request = json.load(sys.stdin)
        answer = {"ok": True, "body": ask(request)}
    except Notice as exc:
        answer = {"ok": False, "error": str(exc)}
    except Exception:
        answer = {"ok": False, "error": "未能完成本次请求，请检查本机助手配置。原稿没有改动。"}
    print(json.dumps(answer, ensure_ascii=False))


if __name__ == "__main__":
    main()

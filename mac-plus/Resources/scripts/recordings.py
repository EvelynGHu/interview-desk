"""One local recording operation per process. Audio never enters drafts or synchronization."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import sys
import tempfile
import time
from datetime import datetime

sys.path.insert(0, str(Path(__file__).resolve().parent))
import assistant
import audio_notes
import domestic
import harness
import local_asr
import xfyun

STORE = Path.home() / "Library/Application Support/InterviewDeskPlus/Recordings"
KEY = re.compile(r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")
MAX_TEXT = 500_000


class Notice(Exception):
    pass


class Stopped(BaseException):
    pass


def stop(signum, frame):
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    assistant.cancel(signum, frame)
    raise Stopped()


def need(test, message):
    if not test:
        raise Notice(message)


def archive(root, req):
    project, person, name = (req.get(k) for k in ("project", "id", "name"))
    need(all(isinstance(v, str) and v.strip() for v in (project, person, name)), "请先选择受访者。")
    root = root.resolve()
    folder = harness.child(root, project)
    need(folder.is_dir(), "选题已变化，请刷新后重试。")
    with harness.project_lock(folder, write=False):
        log, _, _, _ = harness.read(folder)
        row = harness.build(log, {}).get(person)
    need(row and row["name"] == name, "受访者已变化，请刷新后重试。")
    key = hashlib.sha256(json.dumps([str(root), project, person, name]).encode()).hexdigest()
    target = STORE / key
    for path in (STORE.parent, STORE, target):
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
        need(not path.is_symlink() and path.is_dir() and path.stat().st_uid == os.getuid(),
             "请检查本机录音目录。")
        if path != STORE.parent:
            need(not path.stat().st_mode & 0o077, "请将本机录音目录设置为仅自己可读写。")
    return target


def load(path):
    need(path.is_file() and not path.is_symlink() and path.stat().st_size < 32 * 1024**2,
         "未找到这份本机转写，请返回列表刷新。")
    value = json.loads(path.read_text(encoding="utf-8"))
    need(value["job"] == path.stem, "请核对这份录音记录。")
    return value


def save(path, job, **changes):
    job.update(changes)
    tmp = None
    try:
        with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False, encoding="utf-8") as f:
            tmp = Path(f.name)
            json.dump(job, f, ensure_ascii=False, separators=(",", ":"))
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    finally:
        if tmp:
            tmp.unlink(missing_ok=True)


def public(job, detail=False):
    fields = ("job", "title", "engine", "created", "state", "progress", "error", "provider", "author")
    result = {key: job.get(key, "") for key in fields}
    result.update(canResume=bool(job.get("ticket") and not job.get("transcript")),
                  hasText=bool(job.get("transcript")), hasNotes=bool(job.get("notes")))
    if detail:
        for key in ("transcript", "notes", "source", "draft"):
            result[key] = job.get(key, "")
    return result


def validate_text(value):
    need(isinstance(value, str) and value.strip() and "\x00" not in value, "没有可用的转写文字。")
    need(len(value) <= MAX_TEXT, "一次最多可整理 50 万字，请分次处理。")
    return value.strip()


def process(path, req):
    action = req["action"]
    need(req.get("confirm") is True, "请先确认本次转写和整理的范围。")
    provider = req.get("provider")
    need(provider in ("none", "codex", "claude", *domestic.PROVIDERS), "请选择整理方式。")
    access = req.pop("modelAccess", None)
    if provider in domestic.PROVIDERS:
        # Validate before uploading audio or incurring transcription charges.
        try:
            domestic.check_access(provider, access)
        except domestic.ServiceError as exc:
            raise Notice(str(exc)) from None
    else:
        need(access is None, "请重新确认整理模型。")
    if action == "start":
        need(not path.exists(), "本次任务已经提交，请查看原记录。")
        engine = req.get("engine")
        need(engine in ("local", "xfyun", "text"), "请选择转写服务。")
        if engine == "text":
            text = validate_text(req.get("text"))
            title = "导入的转写稿"
        else:
            file = Path(req.get("path", ""))
            need(file.is_absolute() and not file.is_symlink() and file.is_file()
                 and file.suffix.lower()[1:] in xfyun.EXTENSIONS and file.stat().st_size,
                 "请重新选择有效的录音文件。")
            title = file.name
        job = dict(job=path.stem, title=title, created=datetime.now().isoformat(timespec="seconds"),
                   state="local" if engine == "local" else "upload" if engine == "xfyun" else "ready",
                   engine=engine, provider=provider)
        if engine == "text":
            job["transcript"] = text
    else:
        job = load(path)
        engine = job["engine"]
        if action == "resume":
            need(engine == "xfyun" and job.get("ticket") and not job.get("transcript"),
                 "这条记录无需查询，请先查看转写稿。")
        else:
            need(provider != "none" and job.get("transcript"), "请先完成转写并选择整理模型。")
            text = validate_text(req.get("text"))
    if engine == "xfyun" and action != "organize":
        credentials = req.pop("credentials", None)
        need(credentials, "请先设置讯飞密钥。")
    save(path, job, error="", provider=provider, progress="")
    try:
        if engine == "xfyun" and action != "organize":
            if action == "start":
                ticket = xfyun.upload(file, credentials)
                save(path, job, state="waiting", ticket=ticket)
            else:
                save(path, job, state="waiting")
            deadline = time.monotonic() + 2 * 3600
            while True:
                text = xfyun.query(job["ticket"], credentials)
                if text is not None:
                    break
                need(time.monotonic() < deadline, "讯飞还未完成，可稍后继续查询。")
                time.sleep(15)
            del credentials
        elif engine == "local" and action == "start":
            def progress(percent):
                amount = f"{percent}%"
                if job.get("progress") != amount:
                    save(path, job, progress=amount)
            text = local_asr.transcribe(file, progress)
        if action != "organize":
            need(isinstance(text, str) and text.strip(), "未识别出有效语音。")
            job.pop("ticket", None)
            save(path, job, state="ready", transcript=text, progress="")
        if provider != "none":
            def writing(current, total):
                save(path, job, state="writing", progress=f"{current} / {total}")
            text = validate_text(text)
            if action == "organize":
                job["draft"] = text
            save(path, job, state="writing", progress="")
            notes = audio_notes.organize(text, provider, writing, access=access)
            need(notes.strip(), "没有收到整理稿，原始转写已保留。")
            job.pop("draft", None)
            save(path, job, state="ready", notes=notes, author=provider,
                 source=text if text != job["transcript"].strip() else "", progress="")
        return
    except Stopped:
        error = "本机处理已停止。"
    except (xfyun.XFYunError, local_asr.LocalError, audio_notes.NotesError, Notice) as exc:
        error = str(exc)
    except Exception:
        error = "未能完成，请检查本机空间、网络或服务设置。"
    if job["state"] == "upload" and not job.get("ticket") and "订单" not in error:
        error += " 如已上传，请先在讯飞核对订单，避免重复计费。"
    save(path, job, state="paused", error=error, progress="")


def execute(root, req):
    directory = archive(root, req)
    action = req["action"]
    if action == "list":
        jobs = []
        for path in directory.glob("*.json"):
            if KEY.fullmatch(path.stem):
                jobs.append(public(load(path)))
        return dict(ok=True, jobs=sorted(jobs, key=lambda j:j["created"], reverse=True),
                    local=local_asr.available())
    key = req.get("job")
    need(isinstance(key, str) and KEY.fullmatch(key), "请重新选择录音任务。")
    path = directory / (key + ".json")
    if action == "get":
        return dict(ok=True, item=public(load(path), True))
    need(action in ("start", "resume", "organize", "forget"), "不支持的录音操作。")
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Notice("该受访者的录音还在处理中，请稍后重试。")
        if action == "forget":
            need(req.get("confirm") is True, "请先确认移除本机记录。")
            load(path)
            path.unlink()
        else:
            process(path, req)
        return dict(ok=True)
    finally:
        os.close(fd)


if __name__ == "__main__":
    os.umask(0o077)
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    try:
        reply = execute(Path(sys.argv[1]), json.load(sys.stdin))
    except Stopped:
        reply = dict(ok=False, error="已停止，请检查本机任务记录。")
    except Notice as exc:
        reply = dict(ok=False, error=str(exc))
    except Exception:
        reply = dict(ok=False, error="无法读取或保存录音任务，请检查磁盘、目录权限和受访者。")
    print(json.dumps(reply, ensure_ascii=False))

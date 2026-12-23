"""Offline Mandarin transcription with an already-installed OpenAI Whisper.

The desk imports only the standard library. The worker runs in Whisper's own
Python environment and reads the selected recording from a file descriptor.
"""
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys


class LocalError(RuntimeError):
    pass


_MISSING = "本机需要已安装的 Whisper、中文模型和 FFmpeg。可改用讯飞或导入已有转写稿。"
_FAILED = "本机转写未完成。请检查 Whisper、可用内存和录音格式。"
_ERRORS = {
    10: "未能读取本机 Whisper 模型。请检查模型文件是否完整、版本是否匹配。",
    11: "未能完整解码录音。请检查文件，或转成 WAV、M4A、MP3 再试。",
    12: "录音里没有识别出文字。请检查音量和录音语言。",
}
_MODELS = ("large-v3-turbo", "medium", "small", "base", "large-v3", "large-v2", "large-v1", "tiny")
_RATE = 16000


def _tools():
    home = Path.home()
    dirs = [Path("/opt/homebrew/bin"), Path("/usr/local/bin"), Path("/opt/anaconda3/bin"),
            home / ".local/bin", home / "miniconda3/bin", home / "anaconda3/bin",
            home / "miniforge3/bin"]
    dirs.extend(sorted(Path("/Library/Frameworks/Python.framework/Versions").glob("3.*/bin")))
    def executable(path):
        return path.is_file() and os.access(path, os.X_OK)

    ffmpeg = next((d / "ffmpeg" for d in dirs if executable(d / "ffmpeg")), None)
    models = home / ".cache/whisper"
    model = next((models / (m + ".pt") for m in _MODELS if (models / (m + ".pt")).is_file()), None)
    if model and ffmpeg:
        for d in dirs:
            cli = d / "whisper"
            if executable(cli):
                for name in ("python3", "python"):
                    python = cli.resolve().with_name(name)
                    if executable(python):
                        return python, model, ffmpeg
    raise LocalError(_MISSING)


def available():
    """Cheap installation check. Never starts a model or initiates a download."""
    try:
        _tools()
        return True
    except (OSError, RuntimeError):
        return False


def _stamp(second):
    h, rest = divmod(int(second), 3600)
    m, s = divmod(rest, 60)
    return f"[{h:02d}:{m:02d}:{s:02d}]"


def _chunks(stream, np, seconds=120):
    """Bound peak memory regardless of recording length. Split near pauses."""
    capacity = seconds * _RATE * 2
    carry = b""
    offset = 0
    while True:
        block = carry + stream.read(capacity - len(carry))
        if not block:
            break
        samples = np.frombuffer(block, dtype="<i2").astype(np.float32) / 32768
        cut = len(samples)
        if len(block) == capacity:
            # Look for a quiet 200 ms interval in the last 10 seconds.
            step = _RATE // 5
            tail = samples[-10 * _RATE:].reshape(-1, step)
            index = int((tail ** 2).mean(axis=1).argmin())
            cut = len(samples) - 10 * _RATE + index * step + step // 2
        yield offset, samples[:cut]
        offset += cut
        carry = block[cut * 2:]


def _load(model_path, whisper):
    # Passing a name instead of a path would let Whisper download a replacement.
    # Check the same digest as its normal loader, streaming rather than buffering.
    expected = whisper._MODELS[model_path.stem].split("/")[-2]
    digest = hashlib.sha256()
    with model_path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    if expected != digest.hexdigest():
        raise ValueError("model")
    return whisper.load_model(str(model_path), device="cpu")


def _worker(model_path, ffmpeg):
    # /dev/fd/0 keeps the recording's path out of argv and supports seekable M4A.
    options = ["-v", "error", "-protocol_whitelist", "file,pipe", "-format_whitelist",
               "wav,aiff,mp3,flac,mov,ogg,aac,amr,asf,matroska,caf"]
    try:
        seconds = float(subprocess.check_output(
            [str(ffmpeg.with_name("ffprobe")), *options, "-show_entries", "format=duration",
             "-of", "csv=p=0", "/dev/fd/0"], timeout=20))
    except (OSError, ValueError, subprocess.SubprocessError):
        seconds = 0
    os.lseek(0, 0, os.SEEK_SET)
    cmd = [str(ffmpeg), "-nostdin", "-xerror", *options, "-i", "/dev/fd/0",
           "-map", "0:a:0", "-ac", "1", "-ar", str(_RATE), "-f", "s16le", "pipe:1"]
    import numpy as np
    import torch
    import whisper
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    try:
        model = _load(model_path, whisper)
    except Exception:
        return 10
    print(1, flush=True)
    lines = []
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as decoder:
        for offset, samples in _chunks(decoder.stdout, np):
            if np.max(np.abs(samples)) > 0.0001:
                result = model.transcribe(samples, language="zh", fp16=False, verbose=None,
                                          temperature=(0.0, 0.2), condition_on_previous_text=False)
                for seg in result["segments"]:
                    text = " ".join(seg["text"].split())
                    if text:
                        lines.append(_stamp(offset / _RATE + seg["start"]) + " " + text)
            if seconds > 0:
                done = (offset + len(samples)) / (_RATE * seconds)
                print(min(99, 1 + int(done * 98)), flush=True)
        if decoder.wait():
            return 11
    if not lines:
        return 12
    print(json.dumps("\n".join(lines), ensure_ascii=False), flush=True)
    return 0


def transcribe(path, progress=None):
    """Return a timestamped transcript, with no assumed speaker identities."""
    try:
        python, model, ffmpeg = _tools()
        audio = Path(path)
        if not audio.is_file() or not audio.stat().st_size:
            raise LocalError(_ERRORS[11])
        source = audio.open("rb")
    except OSError:
        raise LocalError("无法读取本机录音或转写工具，请检查权限。") from None
    with source:
        if progress:
            progress(0)
        try:
            worker = subprocess.Popen(
                [str(python), "-I", "-B", "-u", "-X", "utf8", str(Path(__file__).resolve()),
                 str(model), str(ffmpeg)], stdin=source, stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL, cwd="/", start_new_session=True,
                env={"HOME": str(Path.home()), "LANG": "zh_CN.UTF-8",
                     "PATH": "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin",
                     "TMPDIR": os.environ.get("TMPDIR", "/tmp")})
        except OSError:
            raise LocalError(_FAILED) from None
        try:
            body = ""
            for line in worker.stdout:
                try:
                    item = json.loads(line)
                except ValueError:
                    continue
                if type(item) is int and 0 <= item < 100 and progress:
                    progress(item)
                elif isinstance(item, str):
                    body = item
            status = worker.wait()
            if status or not body.strip():
                raise LocalError(_ERRORS.get(status, _FAILED))
            if progress:
                progress(100)
            return body
        finally:
            # SIGTERM in the desk helper raises cancellation. Kill both the
            # inference worker and its decoder if that or a callback interrupted us.
            if worker.poll() is None:
                try:
                    os.killpg(worker.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                worker.wait()
            worker.stdout.close()


if __name__ == "__main__":
    sys.exit(_worker(Path(sys.argv[1]), Path(sys.argv[2])))

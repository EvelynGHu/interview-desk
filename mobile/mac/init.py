"""Create private self-hosting credentials. Never prints the secrets or uploads anything."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import stat
from urllib.parse import urlsplit

COMMUNITY = Path.home() / "Library/Application Support/InterviewDeskCommunity"
STORE = COMMUNITY / "Phone"
TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")


def origin_for(raw):
    """Allow a dedicated HTTPS host, optionally with a non-standard port."""
    message = "请用 DESK_ORIGIN 指定 HTTPS 站点，可附端口，不能含用户信息、路径、查询或片段。"
    if not isinstance(raw, str) or not re.fullmatch(r"https://[A-Za-z0-9.-]+(?::[0-9]{1,5})?/?", raw):
        raise ValueError(message)
    parsed = urlsplit(raw)
    try:
        port = parsed.port
    except ValueError:
        raise ValueError(message) from None
    host = parsed.hostname
    if not host or len(host) > 253 or port == 0 or any(
        not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", part)
        for part in host.split(".")
    ):
        raise ValueError(message)
    return "https://" + host + (f":{port}" if port not in (443, None) else "")


def ensure_private(path, *, directory=False):
    details = path.lstat()
    is_valid = stat.S_ISDIR(details.st_mode) if directory else (
        stat.S_ISREG(details.st_mode) and details.st_nlink == 1)
    if not is_valid or details.st_uid != os.getuid() or details.st_mode & 0o077:
        raise ValueError("请检查手机设置目录的归属和权限。目录须为 700，配置文件须为 600。")


def access(folder=STORE):
    ensure_private(folder, directory=True)
    config = folder / "access.json"
    ensure_private(config)
    doc = json.loads(config.read_bytes())
    if not isinstance(doc, dict) or not all(
        isinstance(doc.get(k), str) and TOKEN.fullmatch(doc[k]) for k in ("owner", "key")
    ) or not isinstance(doc.get("root"), str) or not Path(doc["root"]).is_absolute():
        raise ValueError("配对设置不完整，请恢复原有配置。")
    doc["origin"] = origin_for(doc.get("origin"))
    return doc


def create_file(path, value):
    with path.open("xb") as handle:
        os.fchmod(handle.fileno(), 0o600)
        handle.write(value)
        handle.flush()
        os.fsync(handle.fileno())


def configure(args):
    folder = STORE
    flag = folder / "enabled"
    if COMMUNITY.is_symlink() or folder.is_symlink():
        raise ValueError("请使用实际的应用数据目录。")
    if not args.disable and not args.enable:
        origin = origin_for(args.origin)
        work = Path(os.environ.get("INTERVIEW_DESK_ROOT", str(COMMUNITY / "采访工作")))
        if not work.is_absolute() or work.resolve() == Path("/") or work.is_symlink():
            raise ValueError("请用绝对路径指定独立的采访工作目录。")
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    ensure_private(folder, directory=True)
    fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        if args.disable:
            if os.path.lexists(flag):
                ensure_private(flag)
                flag.unlink()
            return "已停用 Mac 同步，设备授权和服务器数据保留。"
        if args.enable:
            access(folder)
            if not os.path.lexists(flag):
                create_file(flag, b"enabled\n")
            ensure_private(flag)
            return "已启用手机同步。下次打开 Mac 采访台时会同步所选工作目录的全部选题。"
        if any(os.path.lexists(folder / n) for n in ("access.json", "owner.sha", "enabled", "latest.json", "backups")):
            raise ValueError("已有手机设置或历史记录，未覆盖。沿用现有配置时使用 --enable。")
        auth = dict(origin=origin, root=str(work.resolve()), owner=secrets.token_urlsafe(32),
                    key=secrets.token_urlsafe(32))
        create_file(folder / "access.json", json.dumps(auth, ensure_ascii=False).encode())
        create_file(folder / "owner.sha", (hashlib.sha256(auth["owner"].encode()).hexdigest()+"\n").encode())
        return "凭据已保存在社区版 Phone 目录。只将 owner.sha 交给服务器，部署完成后运行 --enable。"
    finally:
        os.close(fd)


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--origin", default=os.environ.get("DESK_ORIGIN"), help="站点 HTTPS 地址")
    mode.add_argument("--enable", action="store_true", help="启用已初始化的同步")
    mode.add_argument("--disable", action="store_true", help="停用 Mac 自动同步")
    try:
        print(configure(parser.parse_args()))
    except ValueError as exc:
        if isinstance(exc, json.JSONDecodeError):
            raise SystemExit("本地配置格式错误，已保留原文件。")
        raise SystemExit(str(exc))
    except OSError:
        raise SystemExit("未能读写配置。请先初始化并检查权限，已有文件不会被替换。")

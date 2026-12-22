"""Local per-user installer. Only the two managed artifacts and their receipts are replaced."""
import argparse
from datetime import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile

REPO = Path(__file__).resolve().parents[1]
HOME = Path.home().resolve()
STORE = HOME / "Library/Application Support/InterviewDeskCommunity/Installer"
TARGETS = {
    "app": HOME / "Applications/采访台.app",
    "skill": HOME / ".agents/skills/interview-desk",
}
APP_ID = "org.interviewdesk.local"
SKILL_FILES = (
    "SKILL.md", "agents/openai.yaml", "references/harness.md", "references/operations.md",
    "references/outreach.md", "references/reporting.md", "scripts/assistant.py",
    "scripts/desk.py", "scripts/desk_lock.py", "scripts/harness.py", "scripts/interview_mcp.py", "scripts/selftest.py",
)
APP_V14 = tuple("Contents/" + item for item in (
    "Info.plist", "MacOS/InterviewDesk", "_CodeSignature/CodeResources", "Resources/Desk.icns",
    "Resources/scripts/assistant.py", "Resources/scripts/desk.py", "Resources/scripts/desk_lock.py", "Resources/scripts/harness.py",
    "Resources/web/index.html", "Resources/web/app.js", "Resources/web/deskplus.js",
    "Resources/web/style.css",
    "Helpers/DeskSeal", "Resources/phone/sync.py", "Resources/phone/init.py",
    "Resources/phone/snapshots.py", "Resources/web/phone-panel.js", "Resources/web/phone-panel.css",
))

APP_V15 = APP_V14 + tuple("Contents/Resources/" + item for item in (
    "connect/service.py", "connect/cloud.py", "connect/lan.py", "connect/lan-bridge.js",
    "connect/ui/index.html", "connect/ui/phone.js", "connect/ui/phone.css",
    "connect/vendor/segno/__init__.py", "connect/vendor/segno/encoder.py",
    "connect/vendor/segno/consts.py", "connect/vendor/segno/utils.py",
    "connect/vendor/segno/writers.py", "connect/vendor/segno/LICENSE",
    "web/connect.js", "web/connect.css", "web/envelope.js", "web/conversation.js", "web/conversation.css",
))


APP_V16 = APP_V15 + ("Contents/Resources/web/library.js", "Contents/Resources/connect/ui/library.js")
APP_V17 = APP_V16 + tuple("Contents/Resources/" + sub + "/" + name + "." + ext
                            for sub in ("web", "connect/ui") for name in ("appearance", "format")
                            for ext in ("css", "js"))


APP_V18 = APP_V17 + tuple("Contents/Resources/web/" + name for name in ("research.js", "sticky.js", "sticky.css"))
APP_FILES = APP_V18 + tuple("Contents/Resources/" + name for name in (
    "web/roster.js", "connect/ui/roster.js", "connect/ui/field.js", "connect/ui/field.css",
))


def local_path(path):
    """Reject redirects, including dangling links, underneath the user's home."""
    current = HOME
    for part in path.relative_to(HOME).parts:
        current = current / part
        if current.is_symlink():
            raise ValueError(f"为保护已有文件，已跳过符号链接 {current}")


def receipt(kind, folder, previous=None):
    """Identify a complete installation without opening any unrelated files."""
    files = APP_FILES if kind == "app" else SKILL_FILES
    # Earlier releases had no phone module or Windows lock helper.
    if previous is not None:
        if kind == "app" and isinstance(previous, dict):
            for release in (APP_V15, APP_V16, APP_V17, APP_V18):
                if set(previous) == set(release):
                    files = release
        old = APP_V14 if kind == "app" else SKILL_FILES
        if isinstance(previous, dict) and set(previous) == set(old):
            files = old
        legacy = tuple(name for name in old if not name.endswith("desk_lock.py") and
                       not name.startswith(("Contents/Helpers/", "Contents/Resources/phone/",
                                            "Contents/Resources/web/phone-panel.")))
        if isinstance(previous, dict) and set(previous) == set(legacy):
            files = legacy
    expected = {Path(name) for name in files}
    expected.update(parent for name in files for parent in Path(name).parents)
    for path in folder.rglob("*"):
        if path.is_symlink() or (path.relative_to(folder) not in expected
                                 and path.name not in (".DS_Store", "__pycache__")
                                 and "__pycache__" not in path.relative_to(folder).parts):
            raise ValueError(f"存在额外的文件，已保留原目录 {folder}")
    digests = {}
    for name in files:
        path = folder / name
        if not path.is_file() or path.is_symlink():
            raise ValueError(f"缺少常规文件 {path}")
        digests[name] = hashlib.sha256(path.read_bytes()).hexdigest()
    if kind == "app":
        with (folder / "Contents/Info.plist").open("rb") as stream:
            if plistlib.load(stream).get("CFBundleIdentifier") != APP_ID:
                raise ValueError(f"应用标识不符，已保留 {folder}")
        subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", str(folder)],
                       check=True)
    return {"installer": APP_ID, "kind": kind, "files": digests}


def inspect(kind):
    target = TARGETS[kind]
    record = STORE / (kind + ".json")
    local_path(target)
    local_path(record)
    if not target.exists():
        return False
    tip = "如只需安装应用，请使用 bash install.sh --app-only。" if kind == "skill" else ""
    if not target.is_dir() or not record.is_file():
        raise ValueError(f"同名目标没有本安装器的收据，已保留 {target}。{tip}")
    previous = json.loads(record.read_text(encoding="utf-8"))
    if (not isinstance(previous, dict) or previous.get("installer") != APP_ID
            or previous.get("kind") != kind):
        raise ValueError(f"无法确认安装来源，已保留 {target}。{tip}")
    if previous != receipt(kind, target, previous.get("files")):
        raise ValueError(f"已有本地修改，已保留 {target}。{tip}")
    return True


def prepare(kind, directory):
    stage = directory / TARGETS[kind].name
    if kind == "app":
        if sys.platform != "darwin":
            raise ValueError("应用需要 macOS。只安装技能可使用 --skill-only。")
        subprocess.run(["/bin/bash", "app/build.sh", "--selftest"], cwd=REPO, check=True)
        shutil.copytree(REPO / "dist" / stage.name, stage, symlinks=True)
    else:
        source = REPO / "skills/interview-desk"
        for name in SKILL_FILES:
            src = source / name
            if not src.is_file() or src.is_symlink() or not src.resolve().is_relative_to(source):
                raise ValueError(f"技能源文件无效 {src}")
            dst = stage / name
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
        subprocess.run([sys.executable, "-I", "-B", "-S", str(stage / "scripts/selftest.py")],
                       check=True)
    summary = receipt(kind, stage)
    (directory / (kind + ".json")).write_text(json.dumps(summary), encoding="utf-8")


def publish(directory, pending):
    """Stage all tests before touching existing targets. Roll back moves on failure."""
    backup = None
    moves = []
    try:
        for kind, replacing in pending.items():
            if inspect(kind) != replacing:
                raise ValueError("目标在安装时发生变化，请核对并重试。")
            target = TARGETS[kind]
            target.parent.mkdir(parents=True, exist_ok=True)
            for path in (target, STORE / (kind + ".json")):
                if path.exists():
                    if backup is None:
                        base = STORE / "backups"
                        local_path(base)
                        base.mkdir(exist_ok=True)
                        prefix = datetime.now().strftime("%Y%m%d-%H%M%S-")
                        backup = Path(tempfile.mkdtemp(prefix=prefix, dir=base))
                    path.rename(backup / path.name)
                    moves.append((path, backup / path.name))
                new_path = directory / path.name
                new_path.rename(path)
                moves.append((new_path, path))
    except BaseException:
        for old, new in reversed(moves):
            new.rename(old)
        raise
    if backup:
        print(f"已保留上一版备份 {backup}")
    for kind in pending:
        print(f"已安装 {TARGETS[kind]}")


def main():
    parser = argparse.ArgumentParser(description="在当前用户目录安装采访台。默认安装应用和个人技能。")
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument("--app-only", action="store_true", help="只安装 Mac 应用")
    scope.add_argument("--skill-only", action="store_true", help="只安装 Codex 技能")
    parser.add_argument("--update", action="store_true", help="备份并更新本安装器管理的版本")
    opts = parser.parse_args()
    os.umask(0o077)

    if not opts.app_only and os.path.lexists(HOME / ".codex/skills/interview-desk"):
        raise ValueError("已发现 ~/.codex/skills/interview-desk，保留已有技能。"
                         "如只需安装应用，请使用 bash install.sh --app-only。")
    kinds = ["app"] if opts.app_only else ["skill"] if opts.skill_only else list(TARGETS)
    existing = {kind: inspect(kind) for kind in kinds}
    pending = {k: installed for k, installed in existing.items() if not installed or opts.update}
    for kind in existing.keys() - pending.keys():
        print(f"已安装且保持不变 {TARGETS[kind]}。需要升级时请加 --update。")
    if not pending:
        return
    local_path(STORE)
    STORE.mkdir(parents=True, exist_ok=True)
    fd = os.open(STORE, os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with tempfile.TemporaryDirectory(prefix="stage-", dir=STORE) as temp:
            directory = Path(temp)
            for kind in pending:
                prepare(kind, directory)
            publish(directory, pending)
    finally:
        os.close(fd)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError, plistlib.InvalidFileException) as error:
        sys.exit(f"安装未完成。{error}")

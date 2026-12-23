"""Project lock shared by the local controller and the command-line log."""
from contextlib import contextmanager
import os

if os.name == "nt":
    import msvcrt
else:
    import fcntl


@contextmanager
def project_lock(folder, *, write):
    if os.name == "nt":
        # Windows cannot open directories with os.open. Lock the same byte in a
        # persistent file for all readers and writers. A byte may be past EOF.
        path = folder / ".desk.lock"
        if path.is_symlink():
            raise ValueError("请检查选题目录中的锁文件")
        fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_BINARY, 0o600)
        try:
            msvcrt.locking(fd, msvcrt.LK_LOCK, 1)
            try:
                yield
            finally:
                msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
        finally:
            os.close(fd)
    else:
        # Keep taking the directory flock used by earlier Mac releases.
        fd = os.open(folder, os.O_RDONLY)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX if write else fcntl.LOCK_SH)
            yield
        finally:
            os.close(fd)

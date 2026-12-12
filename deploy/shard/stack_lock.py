"""The isolated-stack lock our box holds around anything that deploys to it, loads it, or stops or starts shard
services: deploy.py, shard.py and backup.py take it through this one helper."""
import fcntl
import os
from pathlib import Path
import time

LOCK = Path("/opt/athanor/isolated-stack.lock")


class isolated_stack_lock:
    """The shared box lock, taken in one atomic step: the holder and time are written to a private file beside the lock
    and hard-linked into place, so the lock never exists empty. A held lock is refused naming its holder, never waited
    on, and the lock is removed when the holder's work ends. Until then its holder also keeps it flocked, which the kernel
    ends with the process: that tells a killed holder from a living one."""

    def __init__(self, holder, path=LOCK):
        self.holder, self.path = holder, path

    def __enter__(self):
        draft = self.path.with_name(f".{self.path.name}.{os.getpid()}")
        self.held = open(draft, "w")
        fcntl.flock(self.held, fcntl.LOCK_EX)
        self.held.write(f"{self.holder} {time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}\n")
        self.held.flush()
        try:
            os.link(draft, self.path)
        except OSError as error:
            self.held.close()
            if not isinstance(error, FileExistsError):
                raise
            raise RuntimeError(f"{self.path} is held: {self.path.read_text().strip()}") from None
        finally:
            draft.unlink()

    def __exit__(self, *_):
        self.path.unlink()
        self.held.close()


def release_abandoned(holder, path=LOCK):
    """Removes the lock a killed run of `holder` left behind, and no other: not a living run's, nor another holder's."""
    try:
        left = open(path)
    except FileNotFoundError:
        return
    with left:
        if not left.read().startswith(f"{holder} "):
            return
        try:
            fcntl.flock(left, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        if path.exists() and os.path.samestat(os.fstat(left.fileno()), path.stat()):
            path.unlink()

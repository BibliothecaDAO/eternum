"""Bring a shard back from a backup: put the copy in place, then deploy this checkout on it.

    restore.py dev|production /opt/athanor/backups/NAME

The copy must be of the environment's chain, and its own restore test must have passed on this box. A chain that still
makes blocks is refused and kept. What the copy replaces is renamed beside it, never deleted (deploy/shard/backup.py).
A restore stopped before its deploy ends is run again, or finished with the deploy command once the node runs.
"""
import json
from pathlib import Path
import subprocess
import sys

import deploy
import shard
from revision import deployment_revision
from teardown import is_backup

USAGE = "Restore takes dev or production, and a backup under /opt/athanor/backups"


def parse_arguments(arguments):
    if len(arguments) == 2 and arguments[0] in ("dev", "production") and is_backup(arguments[1]):
        return arguments[0], Path(arguments[1])
    raise ValueError(USAGE)


def place_backup(environment, backup):
    """Root's half: the copy belongs to root, as do the volumes it goes to."""
    target = deploy.environment_target(environment)
    inputs = deploy.load_inputs(environment)
    deployment_revision(environment)
    directory = Path(target["runDirectory"])
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    chain = deploy.chain_identity(directory, target)
    placed = subprocess.run(["sudo", "-n", sys.executable, str(shard.ROOT / "deploy/shard/backup.py"), "restore",
                             inputs["shard_name"], chain, str(directory / "data"), str(backup)],
                            capture_output=True, text=True)
    if placed.returncode != 0:
        raise deploy.DeploymentRefused(f"Nothing was restored: {refusal(placed)}")
    return directory


def refusal(placed):
    try:
        answer = json.loads(placed.stdout)
        return answer["problem"] if "problem" in answer else "; ".join(answer["problems"])
    except (ValueError, KeyError):
        return (placed.stderr.strip().splitlines() or ["no answer"])[-1]


def run(arguments):
    environment, backup = parse_arguments(arguments)
    try:
        directory = place_backup(environment, backup)
    except Exception as error:
        print(json.dumps(deploy.failure_report(error, "restore backup")))
        return 1
    return deploy.run(environment, directory)


if __name__ == "__main__":
    raise SystemExit(run(sys.argv[1:]))

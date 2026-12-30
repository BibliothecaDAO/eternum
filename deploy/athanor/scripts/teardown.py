"""Remove a shard; mainnet setup and Cloudflare services survive.

    teardown.py dev [/opt/athanor/backups/NAME]
    teardown.py production /opt/athanor/backups/NAME

A box whose own chain the directory lists is refused: unlist it first. Dev's shard is disposable until it is listed.
Production's is removed only after `backup.py verify` accepts a copy of it under
/opt/athanor/backups: proven to restore, of the running chain, taken after its writes closed and with no transaction
since (backup.py quiesce, then capture). Dev takes the same backup when given one, so production's path is rehearsed
on dev. Once a backup verifies, /opt/athanor/logs/teardown-ENVIRONMENT.json records it with the shard's chain before
anything is stopped. While the node runs every run verifies again; only a run whose node is stopped resumes from that
record, and never from another backup or another chain's. A finished teardown keeps its record as teardown-CHAIN.json.

A shard removed after a backup is stopped and kept, not deleted: its volumes and its run directory take the name
SHARD-kept (kept_shard.py). final_copy.py puts it back until another chain stands in its place, and deletes it after.
Dev's shard without a backup is deleted, and so is, after its own backup, a shard that stands in a kept one's place.
"""
from contextlib import redirect_stdout, redirect_stderr
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

import deploy
import kept_shard
import shard


BACKUPS = Path("/opt/athanor/backups")
NODE_STOP_SECONDS = "300"
USAGE = "Teardown takes dev, or production with a verified backup under /opt/athanor/backups"


def parse_arguments(arguments):
    """The environment, and the backup that must verify before its shard is removed: production's always."""
    if arguments == ["dev"]:
        return "dev", None
    if len(arguments) == 2 and arguments[0] in ("dev", "production") and is_backup(arguments[1]):
        return arguments[0], Path(arguments[1])
    raise ValueError(USAGE)


def is_backup(argument):
    backup = Path(argument)
    return backup.is_absolute() and backup.parent == BACKUPS and backup.name not in ("", ".", "..")


LOGS = Path("/opt/athanor/logs")


def verification_record(environment):
    """Where a verified backup is recorded: outside the run directory, so it outlives the removal it permits."""
    return LOGS / f"teardown-{environment}.json"


def require_verified_backup(environment, directory, backup):
    """The backup verified for this shard now, by the checkout's backup.py verify as root (the copy is root's), and
    recorded before anything is stopped. While the node runs it is always verified again, so a shard that reopened its
    writes after an earlier verification is never removed on that record. Only once its node is stopped, where nothing
    can be asked, does the record of this chain and backup let a stopped removal finish."""
    path = verification_record(environment)
    recorded = json.loads(path.read_text()) if path.exists() else None
    identity = kept_shard.identity(directory)
    expected = {**identity, "backup": str(backup)}
    if not deploy.running(directory, "madara"):
        if recorded == expected:
            return
        raise ValueError("This shard's node does not run and no teardown of it verified this backup; nothing was removed")
    check = subprocess.run(["sudo", "-n", sys.executable, str(shard.ROOT / "deploy/shard/backup.py"), "verify",
                            identity["project"], str(backup)], capture_output=True, text=True)
    if check.returncode != 0:
        raise ValueError(f"The backup does not verify; nothing was removed: {check.stdout.strip() or check.stderr.strip()}")
    LOGS.mkdir(mode=0o700, exist_ok=True)
    temporary = path.with_name(f"{path.name}.tmp")
    temporary.write_text(json.dumps(expected))
    temporary.chmod(0o600)
    temporary.replace(path)


def complete_verification_record(environment):
    """A finished teardown keeps its record under its chain, so the next teardown starts from none."""
    path = verification_record(environment)
    if path.exists():
        chain = json.loads(path.read_text())["chain_id"]
        path.replace(LOGS / f"teardown-{chain}.json")


def teardown(arguments, report_stage):
    environment, backup = parse_arguments(arguments)
    target = deploy.environment_target(environment)
    directory = Path(target["runDirectory"])
    with shard.isolated_stack_lock(f"teardown {environment}"):
        if directory.exists():
            deploy.refuse_second_genesis(target["origin"] + "/api", deploy.chain_identity(directory, target))
        if directory.exists() and backup is not None:
            report_stage("verify backup")
            require_verified_backup(environment, directory, backup)
        if directory.exists() and backup is not None and not kept_shard.kept_directory(directory).exists():
            report_stage("stop and keep the shard")
            stop(directory, "--timeout", NODE_STOP_SECONDS)
            kept_shard.keep(directory)
        elif directory.exists():
            report_stage("stop and remove volumes")
            if (directory / "compose.yml").exists():
                stop(directory, "--volumes")
            report_stage("keep deployment logs")
            LOGS.mkdir(mode=0o700, exist_ok=True)
            for log in directory.glob("deploy-*.log"):
                shutil.copyfile(log, LOGS / log.name)
                (LOGS / log.name).chmod(0o600)
            report_stage("remove run directory")
            removed = directory.with_name(f"{directory.name}-removed")
            shutil.rmtree(removed, ignore_errors=True)
            directory.rename(removed)
            shutil.rmtree(removed)
        if backup is not None:
            complete_verification_record(environment)


def stop(directory, *arguments):
    subprocess.run([*deploy.compose(directory), "down", "--remove-orphans", *arguments], check=True,
                   stdout=sys.stdout, stderr=sys.stderr)


def run(arguments):
    parse_arguments(arguments)
    LOGS.mkdir(mode=0o700, exist_ok=True)
    path = LOGS / f"teardown-{time.time_ns()}.log"
    stage = "prepare"
    def report_stage(name):
        nonlocal stage
        stage = name
        print(json.dumps({"stage": name}), flush=True)
    outcome = {"kind": "shard-teardown-complete", "log": str(path)}
    code = 0
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w", buffering=1) as log, redirect_stdout(log), redirect_stderr(log):
        try:
            teardown(arguments, report_stage)
        except Exception as error:
            deploy.write_failure(error)
            outcome.update(deploy.failure_report(error, stage), stage=stage)
            code = 1
    print(json.dumps(outcome))
    return code


if __name__ == "__main__":
    raise SystemExit(run(sys.argv[1:]))

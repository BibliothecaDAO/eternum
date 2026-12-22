"""An environment's chain, from its last write to a proven copy that runs on beside the chain that takes its place.

    final_copy.py close|reopen|remove|put-back|delete-kept dev|production
    final_copy.py take|start|compare dev|production /opt/athanor/backups/NAME

Close refuses every write and keeps the reads, reopen lifts it. Take captures the closed shard, proves the copy
restores, verifies it and, on production, sends it encrypted to the bucket. Start brings that copy into service as a
second shard, on ports of its own and closed to writes. Compare holds it to the environment's own shard row by row
and keeps the answer in the copy's run directory. Remove deletes the running copy and nothing else, never the backup.
Put-back starts the shard a teardown stopped and kept, until another chain stands in its place. Delete-kept deletes
those kept files, once the chain that took its place runs.
Each is safe to run again; start continues a run that stopped, and still does once the environment's own shard is gone.
"""
import json
from pathlib import Path
import shutil
import subprocess
import sys

import deploy
import kept_shard
import shard
from restore import refusal
from teardown import LOGS, is_backup

USAGE = ("Final copy takes close, reopen, remove, put-back or delete-kept with dev or production, or take, start or compare with dev or production "
         "and a backup under /opt/athanor/backups")
PORTS = {"HERALD_PORT": 18081, "RPC_PORT": 18080}
SETTINGS = ("compose.yml", ".env")
BUCKET = ("/etc/shard-backup/bucket.json", "/etc/shard-backup/owner.pub")
WITHOUT_BACKUP, WITH_BACKUP = ("close", "reopen", "remove", "put-back", "delete-kept"), ("take", "start", "compare")


def parse_arguments(arguments):
    action, environment, *backup = arguments if len(arguments) > 1 else (None, None)
    if environment in ("dev", "production"):
        if action in WITHOUT_BACKUP and not backup:
            return action, environment, None
        if action in WITH_BACKUP and len(backup) == 1 and is_backup(backup[0]):
            return action, environment, Path(backup[0])
    raise ValueError(USAGE)


def beside_directory(original):
    return original.with_name(f"{original.name}-beside")


def close(original, _directory, _backup):
    return backup_tool("quiesce", shard.run_identity(original)["project"])


def reopen(original, _directory, _backup):
    return backup_tool("reopen", shard.run_identity(original)["project"])


def take(original, _directory, backup):
    project = shard.run_identity(original)["project"]
    backup_tool("keep", project, str(original / "data"), str(backup))
    verified = backup_tool("verify", project, str(backup))
    if original == Path(deploy.environment_target("production")["runDirectory"]):
        backup_tool("send", str(backup), *BUCKET)
    return {"backup": str(backup), **verified}


def start(original, directory, backup):
    write_settings(original, directory)
    identity = shard.run_identity(directory)
    if not deploy.running(directory, "madara"):
        backup_tool("restore", identity["project"], identity["chain_id"], str(directory / "data"), str(backup))
    with shard.isolated_stack_lock(f"start {identity['project']}"):
        compose(directory, "run", "--rm", "--no-deps", "prepare")
        compose(directory, "up", "-d")
    backup_tool("quiesce", identity["project"])
    return {"running": identity["project"], **PORTS}


def write_settings(original, directory):
    if all((directory / name).exists() for name in SETTINGS):
        return
    values = shard.read_private_environment(original / ".env")
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    shutil.copyfile(original / "compose.yml", directory / "compose.yml")
    shard.write_private_environment(directory / ".env", {**values, "SHARD_NAME": f"{values['SHARD_NAME']}-beside", **PORTS})


def compare(original, directory, backup):
    projects = [shard.run_identity(each)["project"] for each in (original, directory)]
    result = backup_tool("compare", *projects, str(backup))
    shard.write_json(directory / "compared.json", {"backup": str(backup), **result})
    return result


def remove(_original, directory, _backup):
    if not directory.exists():
        return {"removed": str(directory)}
    with shard.isolated_stack_lock(f"remove {directory.name}"):
        if all((directory / name).exists() for name in SETTINGS):
            compose(directory, "down", "--volumes", "--remove-orphans")
        subprocess.run(["sudo", "-n", "rm", "-rf", str(directory)], check=True)
    return {"removed": str(directory)}


def put_back(original, _directory, _backup):
    kept = kept_shard.kept_directory(original)
    with shard.isolated_stack_lock(f"put back {original.name}"):
        if kept.exists():
            kept_shard.put_back(original)
        identity = shard.run_identity(original)
        (LOGS / f"teardown-{identity['chain_id']}.json").unlink(missing_ok=True)
        compose(original, "run", "--rm", "--no-deps", "prepare")
        compose(original, "up", "-d")
    return {"running": identity["project"], "chain": identity["chain_id"]}


def delete_kept(original, _directory, _backup):
    kept = kept_shard.kept_directory(original)
    with shard.isolated_stack_lock(f"delete {kept.name}"):
        if kept.exists():
            if not original.exists() or not deploy.running(original, "madara"):
                raise deploy.DeploymentRefused("No chain runs in the kept shard's place: it was not deleted")
            kept_shard.delete(original)
    return {"deleted": str(kept)}


def compose(directory, *arguments):
    subprocess.run([*deploy.compose(directory), *arguments], check=True, stdout=sys.stderr, stderr=sys.stderr)


def backup_tool(command, *arguments):
    done = subprocess.run(["sudo", "-n", sys.executable, str(shard.ROOT / "deploy/shard/backup.py"), command, *arguments],
                          capture_output=True, text=True)
    if done.returncode != 0:
        raise deploy.DeploymentRefused(f"{command}: {refusal(done)}")
    return json.loads(done.stdout)


ACTIONS = {"close": close, "reopen": reopen, "take": take, "start": start, "compare": compare, "remove": remove,
           "put-back": put_back, "delete-kept": delete_kept}


def run(arguments):
    action, environment, backup = parse_arguments(arguments)
    original = Path(deploy.environment_target(environment)["runDirectory"])
    try:
        print(json.dumps(ACTIONS[action](original, beside_directory(original), backup)))
        return 0
    except Exception as error:
        print(json.dumps(deploy.failure_report(error, f"final copy {action}")))
        return 1


if __name__ == "__main__":
    raise SystemExit(run(sys.argv[1:]))

"""Keep an environment's chain running beside the one that takes its place.

    beside.py start dev|production /opt/athanor/backups/NAME
    beside.py compare dev|production /opt/athanor/backups/NAME
    beside.py remove dev|production

Start brings the copy into service as a second shard, on ports of its own and closed to writes; the environment's own
shard is not touched. Compare holds the copy to that shard row by row (deploy/shard/backup.py) and keeps the answer in
its run directory. Remove deletes the copy and nothing else. Each is safe to run again; start continues a run that
stopped, and still does once the environment's own shard is gone.
"""
import json
from pathlib import Path
import shutil
import subprocess
import sys

import deploy
import shard
from restore import refusal
from teardown import is_backup

USAGE = "Beside takes start or compare with dev or production and a backup under /opt/athanor/backups, or remove with dev or production"
PORTS = {"HERALD_PORT": 18081, "RPC_PORT": 18080}
SETTINGS = ("compose.yml", ".env")


def parse_arguments(arguments):
    action, environment, *backup = arguments if len(arguments) > 1 else (None, None)
    if environment in ("dev", "production"):
        if action == "remove" and not backup:
            return action, environment, None
        if action in ("start", "compare") and len(backup) == 1 and is_backup(backup[0]):
            return action, environment, Path(backup[0])
    raise ValueError(USAGE)


def beside_directory(original):
    return original.with_name(f"{original.name}-beside")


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


def compose(directory, *arguments):
    subprocess.run([*deploy.compose(directory), *arguments], check=True, stdout=sys.stderr, stderr=sys.stderr)


def backup_tool(command, *arguments):
    done = subprocess.run(["sudo", "-n", sys.executable, str(shard.ROOT / "deploy/shard/backup.py"), command, *arguments],
                          capture_output=True, text=True)
    if done.returncode != 0:
        raise deploy.DeploymentRefused(f"{command}: {refusal(done)}")
    return json.loads(done.stdout)


ACTIONS = {"start": start, "compare": compare, "remove": remove}


def run(arguments):
    action, environment, backup = parse_arguments(arguments)
    original = Path(deploy.environment_target(environment)["runDirectory"])
    try:
        print(json.dumps(ACTIONS[action](original, beside_directory(original), backup)))
        return 0
    except Exception as error:
        print(json.dumps(deploy.failure_report(error, f"{action} the copy beside")))
        return 1


if __name__ == "__main__":
    raise SystemExit(run(sys.argv[1:]))

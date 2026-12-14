#!/usr/bin/env python3
"""Replace a leaked guardian or randomness key of a shard.

    python3 deploy/athanor/scripts/operator-command.py replace-key ENVIRONMENT guardian|randomness [LEAKED_PUBLIC_KEY]

Without the leaked key it only reports the public key Games names. With it, Games stops naming that key, the shard's
records follow, and the RPC and Herald start again on them. Run again with the same key, it sends nothing.
"""
from pathlib import Path
import re
import subprocess
import sys

import deploy
import shard
from directory import wait_for_identity

USAGE = "replace-key takes dev or production, guardian or randomness, and the leaked public key to replace it"


def parse_arguments(arguments):
    environment, role, *leaked = [*arguments, "", ""][:max(2, len(arguments))]
    if (environment in ("dev", "production") and role in ("guardian", "randomness") and len(leaked) <= 1
            and all(re.fullmatch(r"0x[0-9a-fA-F]{1,64}", key) for key in leaked)):
        return environment, role, leaked
    raise ValueError(USAGE)


def key_command(directory, role, leaked):
    return [*deploy.compose(directory), "run", "--rm", "--no-deps", "init", "replace-key", role, *leaked]


def run(arguments):
    environment, role, leaked = parse_arguments(arguments)
    directory = Path(deploy.environment_target(environment)["runDirectory"])
    inputs = {**deploy.load_inputs(environment), **shard.run_identity(directory)}
    with shard.isolated_stack_lock(f"replace-key {environment} {role}"):
        subprocess.run(key_command(directory, role, leaked), check=True, stdout=sys.stdout, stderr=sys.stderr)
        if leaked:
            restart_on_recorded_keys(directory, inputs)
    return 0


def restart_on_recorded_keys(directory, inputs):
    deploy.run_compose(directory, "up", "-d", "--no-deps", "--force-recreate", "rpc")
    deploy.replace_herald(directory)
    wait_for_identity(inputs)


if __name__ == "__main__":
    raise SystemExit(run(sys.argv[1:]))

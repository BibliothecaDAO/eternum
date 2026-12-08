#!/usr/bin/env python3
"""Re-rate a live game's castles on a shard, as the release that changed castle labor asks.

    python3 deploy/athanor/scripts/operator-command.py catch-up-castles ENVIRONMENT GAME_ID

The shard's init container signs with the operator key it reads from its own data; no key crosses the command line or
the output. The action ships in the init image, so the shard must run an image built from a checkout that has it. It
prints each transaction and the realms it sent. The contract re-rates a realm once, so a second run changes nothing.
"""
import json
from pathlib import Path
import re
import subprocess
import sys

import deploy
import shard

USAGE = "catch-up-castles takes dev or production and one game id"


def parse_arguments(arguments):
    if len(arguments) == 2 and arguments[0] in ("dev", "production") and re.fullmatch(r"[1-9][0-9]*", arguments[1]):
        return arguments[0], int(arguments[1])
    raise ValueError(USAGE)


def catch_up_command(directory, game_id):
    return [*deploy.compose(directory), "run", "--rm", "--no-deps", "init", "catch-up-castles", str(game_id)]


def run(arguments):
    environment, game_id = parse_arguments(arguments)
    target = json.loads((shard.ROOT / "deploy/first/environments.json").read_text())[environment]
    with shard.isolated_stack_lock(f"catch-up-castles {environment} {game_id}"):
        subprocess.run(catch_up_command(Path(target["runDirectory"]), game_id), check=True,
                       stdout=sys.stdout, stderr=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(run(sys.argv[1:]))

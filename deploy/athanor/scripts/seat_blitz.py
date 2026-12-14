#!/usr/bin/env python3
from pathlib import Path
import re
import subprocess
import sys

import deploy
import shard

USAGE = "seat-blitz takes dev or production, one game id and the players' game account addresses"


def parse_arguments(arguments):
    environment, game_id, *players = [*arguments, "", ""][:max(2, len(arguments))]
    if (environment in ("dev", "production") and re.fullmatch(r"[1-9][0-9]*", game_id) and players
            and all(re.fullmatch(r"0x[0-9a-fA-F]{1,64}", player) for player in players)):
        return environment, int(game_id), players
    raise ValueError(USAGE)


def seat_command(directory, game_id, players):
    return [*deploy.compose(directory), "run", "--rm", "--no-deps", "init", "seat-blitz", str(game_id), *players]


def run(arguments):
    environment, game_id, players = parse_arguments(arguments)
    directory = Path(deploy.environment_target(environment)["runDirectory"])
    with shard.isolated_stack_lock(f"seat-blitz {environment} {game_id}"):
        subprocess.run(seat_command(directory, game_id, players), check=True, stdout=sys.stdout, stderr=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(run(sys.argv[1:]))

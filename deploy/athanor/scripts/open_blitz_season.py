#!/usr/bin/env python3
from pathlib import Path
import re
import subprocess
import sys

import deploy
import shard

USAGE = "open-blitz-season takes dev or production and the season game's id"


def parse_arguments(arguments):
    if len(arguments) == 2 and arguments[0] in ("dev", "production") and re.fullmatch(r"[1-9][0-9]*", arguments[1]):
        return arguments[0], int(arguments[1])
    raise ValueError(USAGE)


def open_command(directory, season_game_id):
    return [*deploy.compose(directory), "run", "--rm", "--no-deps", "init", "open-blitz-season", str(season_game_id)]


def run(arguments):
    environment, season_game_id = parse_arguments(arguments)
    directory = Path(deploy.environment_target(environment)["runDirectory"])
    with shard.isolated_stack_lock(f"open-blitz-season {environment} {season_game_id}"):
        subprocess.run(open_command(directory, season_game_id), check=True, stdout=sys.stdout, stderr=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(run(sys.argv[1:]))

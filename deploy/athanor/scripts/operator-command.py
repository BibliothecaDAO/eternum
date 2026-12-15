#!/usr/bin/env python3
"""Run a shard command with the environment credential read from its protected file."""
import os
from pathlib import Path
import sys
import shard
import restore
import teardown
import catch_up_castles
import record_blitz_roster
import open_blitz_season
import replace_key
from operator_token import operator_environment

COMMANDS = {"deploy": "deploy.py", "teardown": "teardown.py", "restore": "restore.py",
            "catch-up-castles": "catch_up_castles.py",
            "record-blitz-roster": "record_blitz_roster.py", "open-blitz-season": "open_blitz_season.py",
            "replace-key": "replace_key.py"}


def run(command, arguments):
    if command not in COMMANDS:
        raise ValueError("Use a listed shard command")
    if command == "teardown":
        teardown.parse_arguments(arguments)
    if command == "restore":
        restore.parse_arguments(arguments)
    if command == "catch-up-castles":
        catch_up_castles.parse_arguments(arguments)
    if command == "record-blitz-roster":
        record_blitz_roster.parse_arguments(arguments)
    if command == "open-blitz-season":
        open_blitz_season.parse_arguments(arguments)
    if command == "replace-key":
        replace_key.parse_arguments(arguments)
    executable = str(Path(__file__).with_name(COMMANDS[command]))
    os.execve(sys.executable, [sys.executable, executable, *arguments], {**os.environ, **operator_environment()})


if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit("Usage: python3 deploy/athanor/scripts/operator-command.py deploy|teardown|restore|catch-up-castles|record-blitz-roster|open-blitz-season|replace-key ARGUMENTS")
    run(sys.argv[1], sys.argv[2:])

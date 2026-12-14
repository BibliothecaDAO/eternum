#!/usr/bin/env python3
"""Run a shard command with the environment credential read from its protected file."""
import os
from pathlib import Path
import sys
import shard
import teardown
import catch_up_castles
import replace_key
import seat_blitz
from operator_token import operator_environment

COMMANDS = {"deploy": "deploy.py", "teardown": "teardown.py", "catch-up-castles": "catch_up_castles.py",
            "seat-blitz": "seat_blitz.py", "replace-key": "replace_key.py"}


def run(command, arguments):
    if command not in COMMANDS:
        raise ValueError("Use a listed shard command")
    if command == "teardown":
        teardown.parse_arguments(arguments)
    if command == "catch-up-castles":
        catch_up_castles.parse_arguments(arguments)
    if command == "seat-blitz":
        seat_blitz.parse_arguments(arguments)
    if command == "replace-key":
        replace_key.parse_arguments(arguments)
    executable = str(Path(__file__).with_name(COMMANDS[command]))
    os.execve(sys.executable, [sys.executable, executable, *arguments], {**os.environ, **operator_environment()})


if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit("Usage: python3 deploy/athanor/scripts/operator-command.py deploy|teardown|catch-up-castles|seat-blitz|replace-key ARGUMENTS")
    run(sys.argv[1], sys.argv[2:])

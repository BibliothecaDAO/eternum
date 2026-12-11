#!/usr/bin/env python3
import json
from pathlib import Path
import subprocess
import sys
import time
from urllib.error import URLError

import deploy
import shard
from service_requests import service_json

USAGE = "serve-herald takes dev or production and ts or rs: the Herald that answers the shard's public Herald port"
SERVICES = {"ts": "herald", "rs": "herald-rs"}
PUBLIC_PORT = deploy.PUBLIC_HERALD_PORT
READY_SECONDS = 120


def parse_arguments(arguments):
    if len(arguments) == 2 and arguments[0] in ("dev", "production") and arguments[1] in SERVICES:
        return arguments[0], arguments[1]
    raise ValueError(USAGE)


def write_ports(environment_file, ports):
    lines = [line for line in environment_file.read_text().splitlines() if line.split("=", 1)[0] not in ports]
    environment_file.write_text("".join(f"{line}\n" for line in [*lines, *(f"{key}={value}" for key, value in ports.items())]))


def switch_commands(directory):
    services = list(SERVICES.values())
    return [[*deploy.compose(directory), "stop", *services], [*deploy.compose(directory), "up", "-d", "--no-deps", *services]]


def wait_until_served(directory, serving, public_herald_url):
    published = subprocess.check_output([*deploy.compose(directory), "port", SERVICES[serving], "3003"], text=True).strip()
    if published.rsplit(":", 1)[-1] != PUBLIC_PORT:
        raise RuntimeError(f"{SERVICES[serving]} publishes {published}, not port {PUBLIC_PORT}")
    deadline = time.monotonic() + READY_SECONDS
    while time.monotonic() < deadline:
        try:
            if service_json(public_herald_url.rstrip("/") + "/health", timeout=3).get("success") is True:
                return
        except (URLError, TimeoutError, ConnectionError, ValueError):
            pass
        time.sleep(1)
    raise RuntimeError(f"{public_herald_url} did not answer /health within {READY_SECONDS} s")


def run_directory(environment):
    return Path(json.loads((shard.ROOT / "deploy/first/environments.json").read_text())[environment]["runDirectory"])


def run(arguments):
    environment, serving = parse_arguments(arguments)
    directory = run_directory(environment)
    environment_file = directory / ".env"
    with shard.isolated_stack_lock(f"serve-herald {environment} {serving}"):
        if deploy.served_herald_ports(directory) != deploy.herald_ports(serving):
            write_ports(environment_file, deploy.herald_ports(serving))
            for command in switch_commands(directory):
                subprocess.run(command, check=True, stdout=sys.stdout, stderr=sys.stderr)
        wait_until_served(directory, serving, deploy.load_inputs(environment)["public_herald_url"])
    print(f"{environment}: {SERVICES[serving]} answers port {PUBLIC_PORT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(run(sys.argv[1:]))

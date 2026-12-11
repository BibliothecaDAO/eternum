#!/usr/bin/env python3
from pathlib import Path
import subprocess
import sys
import time
from urllib.error import URLError

import deploy
import shard
from service_requests import service_json

USAGE = "serve-herald takes a deployment environment and ts or rs: the Herald that answers the shard's public Herald port"
SERVICES = {"ts": "herald", "rs": "herald-rs"}
PUBLIC_PORT = deploy.PUBLIC_HERALD_PORT
READY_SECONDS = 120


def parse_arguments(arguments):
    if len(arguments) != 2 or arguments[1] not in SERVICES:
        raise ValueError(USAGE)
    try:
        return deploy.environment_target(arguments[0]), arguments[1]
    except ValueError:
        raise ValueError(USAGE) from None


def write_ports(environment_file, ports):
    lines = [line for line in environment_file.read_text().splitlines() if line.split("=", 1)[0] not in ports]
    environment_file.write_text("".join(f"{line}\n" for line in [*lines, *(f"{key}={value}" for key, value in ports.items())]))


def switch_commands(directory):
    services = list(SERVICES.values())
    return [[*deploy.compose(directory), "stop", *services], [*deploy.compose(directory), "up", "-d", "--no-deps", *services]]


def published_ports(directory):
    return {herald: published_port(directory, service) for herald, service in SERVICES.items()}


def published_port(directory, service):
    try:
        published = subprocess.check_output([*deploy.compose(directory), "port", service, "3003"], text=True,
                                            stderr=subprocess.DEVNULL).strip()
    except subprocess.CalledProcessError:
        return None
    return published.rsplit(":", 1)[-1] or None


def serves(directory, serving):
    expected = {herald: deploy.herald_ports(serving)[key] for herald, key in deploy.HERALD_PORT_KEYS.items()}
    return deploy.served_herald_ports(directory) == deploy.herald_ports(serving) and published_ports(directory) == expected


def wait_until_served(directory, serving, public_herald_url):
    if not serves(directory, serving):
        raise RuntimeError(f"{SERVICES[serving]} does not publish port {PUBLIC_PORT}: {published_ports(directory)}")
    deadline = time.monotonic() + READY_SECONDS
    while time.monotonic() < deadline:
        try:
            if service_json(public_herald_url.rstrip("/") + "/health", timeout=3).get("success") is True:
                return
        except (URLError, TimeoutError, ConnectionError, ValueError):
            pass
        time.sleep(1)
    raise RuntimeError(f"{public_herald_url} did not answer /health within {READY_SECONDS} s")


def run(arguments):
    target, serving = parse_arguments(arguments)
    environment, directory = target["environment"], Path(target["runDirectory"])
    with shard.isolated_stack_lock(f"serve-herald {environment} {serving}"):
        if not serves(directory, serving):
            write_ports(directory / ".env", deploy.herald_ports(serving))
            for command in switch_commands(directory):
                subprocess.run(command, check=True, stdout=sys.stdout, stderr=sys.stderr)
        wait_until_served(directory, serving, deploy.load_inputs(environment)["public_herald_url"])
    print(f"{environment}: {SERVICES[serving]} answers port {PUBLIC_PORT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(run(sys.argv[1:]))

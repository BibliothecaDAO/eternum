#!/usr/bin/env python3
"""Initialize the host-owned shard; the compose file owns every running service."""
import ipaddress
import json
import os
from pathlib import Path
import re
import shutil
import socket
import struct
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "deploy/athanor/scripts"))
import shard
from operator_token import operator_environment

DATA = Path("/data")
# Each service's config volume. It holds only copies of files in DATA, republished on every start, so a backup of
# DATA restores onto fresh volumes on a new host.
PUBLIC, HERALD_CONFIG = Path("/public"), Path("/herald-config")
POSTGRES_CONFIG = Path("/postgres-config")
# The settings that fix the shard's identity. The rest (node image, capacity, public URLs) are operational and are
# rendered again on every start.
IDENTITY = ("shard", "chain_id", "guardian_url", "l2_gas_bound")
RELEASE_FACTS = Path("/release/release-facts.json")
# Madara's compiled-class cache, mounted read-only from its data volume.
MADARA_NATIVE_CACHE = Path("/madara/native_classes")


def configuration():
    chain_id = os.environ["CHAIN_ID"]
    config = {
        "shard": chain_id.lower().replace("_", "-"), "chain_id": chain_id, "port_base": 0,
        "guardian_url": os.environ["GUARDIAN_URL"], "public_rpc_url": os.environ["PUBLIC_RPC_URL"],
        "public_herald_url": os.environ["PUBLIC_HERALD_URL"],
        "l2_gas_bound": os.environ["L2_GAS_BOUND"],
        "launcher_public_key": os.environ["LAUNCHER_PUBLIC_KEY"],
        "relay_public_key": os.environ["RELAY_PUBLIC_KEY"],
        "player_capacity": int(os.environ["PLAYER_CAPACITY"]),
        "block_time": os.environ.get("BLOCK_TIME", "2s"),
        "chain_config": os.environ.get("CHAIN_CONFIG", str(ROOT / "deploy/athanor/chain-config.yaml")),
    }
    shard.validate_shard_identity(config)
    shard.validate_runtime_configuration(config)
    return config


def default_gateway(route_table):
    """The IPv4 default route's gateway in /proc/net/route text: on the shard's Compose network, the host side
    that every connection to a published port arrives from."""
    for line in route_table.splitlines()[1:]:
        fields = line.split()
        if len(fields) > 2 and fields[1] == "00000000":
            return socket.inet_ntoa(struct.pack("<L", int(fields[2], 16)))
    raise ValueError("no default route to derive the trusted proxy from")


def trusted_proxy(environ, route_table):
    """An explicit TRUSTED_PROXY wins. Behind loopback bindings only the host's tunnel reaches the services, through
    the network gateway, so that is the proxy; exposed bindings trust no one."""
    if environ.get("TRUSTED_PROXY"):
        return str(ipaddress.ip_address(environ["TRUSTED_PROXY"]))
    if ipaddress.ip_address(environ.get("BIND_ADDRESS", "127.0.0.1")).is_loopback:
        return default_gateway(route_table)
    return None


# Written on every start rather than recorded with the shard's identity: recreating the network can move its
# gateway.
def publish_trusted_proxy():
    proxy = trusted_proxy(os.environ, Path("/proc/net/route").read_text())
    target = PUBLIC / "proxy.env"
    target.write_text(f"RPC_TRUSTED_PROXY={proxy}\n" if proxy else "")
    target.chmod(0o644)


def environment(config):
    return {**shard.deployment_environment(config, DATA), **operator_environment(), "RPC_URL": shard.PRIVATE_NODE_RPC_URL,
            "HERALD_URL": "http://herald:3003"}


def prepare(config):
    publish_trusted_proxy()
    DATA.mkdir(exist_ok=True)
    DATA.chmod(0o700)
    record = DATA / "init-configuration.json"
    if record.exists():
        refuse_changed_identity(json.loads(record.read_text()), config)
    else:
        if (DATA / "initialized.json").exists():
            raise ValueError("Incomplete deployed identity: restore init-configuration.json from the same shard backup before retrying")
        shard.write_json(record, identity(config))
    initialize_identity(config)
    shard.run(["bun", "deploy/athanor/scripts/host-accounts.ts", "verify-vrf", str(DATA)], DATA, "verify-vrf")
    publish_prepared_config(config)
    shard.write_json(record, identity(config))


def identity(config):
    return {key: config[key] for key in IDENTITY}


def refuse_changed_identity(recorded, config):
    if identity(recorded) != identity(config):
        raise ValueError("Existing shard configuration differs; never reinitialize its identity")


def initialize_identity(config):
    shard.run(["bun", "deploy/athanor/scripts/host-accounts.ts", "initialize", str(DATA)], DATA, "host-accounts-initialize")
    if not (DATA / "native-world.json").exists() or not (DATA / "chain-config.yaml").exists():
        if (DATA / "initialized.json").exists():
            raise ValueError("Incomplete deployed shard: restore its private backup before retrying; never replace keys or chain state")
        shard.initialize_shard_identity(config, DATA, environment(config)["DEPLOYER_ACCOUNT_ADDRESS"])


def publish_prepared_config(config):
    shard.prepare_runtime_files(DATA, environment(config))
    password = POSTGRES_CONFIG / "postgres-password"
    password.write_text(shard.read_private_environment(DATA / "postgres.env")["POSTGRES_PASSWORD"])
    password.chmod(0o644)
    publish("native-world.json", PUBLIC)
    publish("chain-config.yaml", PUBLIC)
    publish("collector.json", PUBLIC)
    publish("herald.env", HERALD_CONFIG)


def publish(name, destination):
    target = destination / name
    temporary = destination / (name + ".tmp")
    shutil.copyfile(DATA / name, temporary)
    temporary.chmod(0o644)
    os.replace(temporary, target)


def deploy(config):
    env = environment(config)
    head = shard.wait_for_head_block(env["RPC_URL"])
    complete = DATA / "initialized.json"
    unchecked = remember_first_unchecked_block(head + 1 if complete.exists() else 0)
    if complete.exists():
        shard.run(["bun", "deploy/athanor/scripts/inspect-shard-roles.ts", str(DATA), env["RPC_URL"]], DATA, "shard-roles", env)
        record = json.loads(complete.read_text())
    else:
        record = deploy_world_once(config, env)
    report_unprovable_blocks(env, unchecked)
    publish("native-world.json", PUBLIC)
    shard.write_json(complete, record)
    warm_native_classes(env)
    print(complete.read_text())


def remember_first_unchecked_block(first):
    unchecked = DATA / shard.FIRST_UNCHECKED_BLOCK
    if not unchecked.exists():
        unchecked.write_text(str(first))
    return unchecked


def report_unprovable_blocks(env, unchecked):
    try:
        shard.run(["bun", "deploy/athanor/scripts/check-provable-blocks.ts", env["RPC_URL"], unchecked.read_text()], DATA, "provable-blocks", env)
    except subprocess.CalledProcessError:
        print(json.dumps({"event": "blocks_not_provable", "log": "provable-blocks.log"}))
        return
    unchecked.unlink()


# The first play of a class runs on the VM while Madara compiles it; every start compiles the world's classes first.
def warm_native_classes(env):
    shard.run(["bun", "deploy/athanor/scripts/warm-native-classes.ts", str(DATA), env["RPC_URL"], str(MADARA_NATIVE_CACHE)],
              DATA, "native-warm", env)


def bring_to_shipped_releases(config):
    env = environment(config)
    unchecked = remember_first_unchecked_block(shard.wait_for_head_block(env["RPC_URL"]) + 1)
    shard.register_world_releases(config, DATA, env, shipped_releases())
    report_unprovable_blocks(env, unchecked)
    publish("native-world.json", PUBLIC)
    warm_native_classes(env)


def deploy_world_once(config, env):
    shard.run(["bun", "deploy/athanor/scripts/host-accounts.ts", "deploy", str(DATA)], DATA, "host-account-deploy", env)
    shard.register_world_releases(config, DATA, env, shipped_releases())
    shard.run(["bun", "deploy/athanor/scripts/inspect-shard-roles.ts", str(DATA), env["RPC_URL"]], DATA, "shard-roles", env)
    shard.save_harness_environment(DATA, env)
    manifest = json.loads((DATA / "native-world.json").read_text())
    return {"chainId": manifest["shard"]["chainId"], "world": manifest["world"]["address"]}


def shipped_releases():
    return json.loads(RELEASE_FACTS.read_text())["releases"]


def catch_up_castles(config, game_id):
    env = environment(config)
    subprocess.run(catch_up_castles_command(env, game_id), cwd=ROOT, env=env, check=True)


def catch_up_castles_command(env, game_id):
    return ["bun", "config/deployer/clean/cli/deploy-world.ts", "--catch-up-castles", env["HERALD_URL"],
            "--manifest", env["NATIVE_WORLD_MANIFEST"], "--rpc-url", env["RPC_URL"], "--game-id", str(game_id)]


def game_id_of(arguments):
    if len(arguments) != 1 or not re.fullmatch(r"[1-9][0-9]*", arguments[0]):
        raise ValueError("catch-up-castles takes one game id")
    return int(arguments[0])


def record_blitz_roster(config, game_id, players):
    env = environment(config)
    subprocess.run(record_blitz_roster_command(env, game_id, players), cwd=ROOT, env=env, check=True)


def record_blitz_roster_command(env, game_id, players):
    return ["bun", "config/deployer/clean/cli/deploy-world.ts", "--record-blitz-roster", ",".join(players),
            "--manifest", env["NATIVE_WORLD_MANIFEST"], "--rpc-url", env["RPC_URL"], "--game-id", str(game_id)]


def open_blitz_season(config, season_game_id):
    env = environment(config)
    subprocess.run(open_blitz_season_command(env, season_game_id), cwd=ROOT, env=env, check=True)


def open_blitz_season_command(env, season_game_id):
    return ["bun", "config/deployer/clean/cli/deploy-world.ts", "--open-blitz-season", "true",
            "--manifest", env["NATIVE_WORLD_MANIFEST"], "--rpc-url", env["RPC_URL"], "--game-id", str(season_game_id)]


def replace_key(config, arguments):
    env = environment(config)
    chain_id = json.loads((DATA / "native-world.json").read_text())["shard"]["chainId"]
    guardian = shard.read_guardian_identity(config["guardian_url"], chain_id)["guardianPublicKey"]
    subprocess.run(replace_key_command(guardian, *arguments), cwd=ROOT, env=env, check=True)
    publish("native-world.json", PUBLIC)


def replace_key_command(published_guardian, role, *leaked):
    return ["bun", "deploy/athanor/scripts/replace-key.ts", str(DATA), role, published_guardian, *leaked]


def check_release_line():
    if (DATA / "initialized.json").exists():
        shard.run(["bun", "config/deployer/clean/cli/deploy-world.ts", "--preflight",
                   "--manifest", str(DATA / "native-world.json")], DATA, "release-preflight")


def harness_invocation(args, environ, data=DATA, started=None):
    """The harness command against this shard: its private settings from harness.env, its reports under
    data/harness/<start time> unless the caller names a directory."""
    environment = {**environ, **operator_environment(),
                   **shard.read_private_environment(data / "harness.env"), **shard.host_credentials(data)}
    environment["HARNESS_ADMIN_RPC_URL"] = shard.PRIVATE_NODE_RPC_URL
    environment["RPC_URL"] = environ["PUBLIC_RPC_URL"]
    environment["HERALD_URL"] = environ["PUBLIC_HERALD_URL"]
    # The host runner may rewrite harness.env with host paths. Inside the image, DATA is the mounted copy.
    for field, filename in (("NATIVE_WORLD_MANIFEST", "native-world.json"),
                            ("SHARD_HOST_ACCOUNTS", "host-accounts.json")):
        environment[field] = str(data / filename)
    stamp = time.strftime("%Y%m%dT%H%M%SZ", started or time.gmtime())
    environment.setdefault("HARNESS_OUTPUT_DIRECTORY", str(data / "harness" / stamp))
    return ["bun", "deploy/athanor/harness/run.ts", *args], environment


def run_as_host_user():
    """Prepare writable mounts as root, then use the same identity as the harness for every credential read."""
    uid, gid = int(os.environ["HOST_UID"]), int(os.environ["HOST_GID"])
    if os.geteuid() == 0:
        for directory in (DATA, PUBLIC, HERALD_CONFIG, POSTGRES_CONFIG):
            directory.mkdir(exist_ok=True)
            for path in (directory, *directory.rglob("*")):
                os.chown(path, uid, gid, follow_symlinks=False)
        os.setgroups([])
        os.setgid(gid)
        os.setuid(uid)
    elif os.geteuid() != uid:
        raise ValueError("Initializer must run as HOST_UID or root")


if __name__ == "__main__":
    os.umask(0o077)
    run_as_host_user()
    action = sys.argv[1]
    if action == "harness":
        # The harness runs as the host user, so what it writes is already the user's: it execs before any chown.
        argv, environment = harness_invocation(sys.argv[2:], os.environ)
        os.execvpe(argv[0], argv, environment)
    config = configuration()
    if action == "prepare":
        prepare(config)
    elif action == "deploy":
        deploy(config)
    elif action == "release":
        bring_to_shipped_releases(config)
    elif action == "preflight":
        check_release_line()
    elif action == "catch-up-castles":
        catch_up_castles(config, game_id_of(sys.argv[2:]))
    elif action == "record-blitz-roster":
        record_blitz_roster(config, game_id_of(sys.argv[2:3]), sys.argv[3:])
    elif action == "open-blitz-season":
        open_blitz_season(config, game_id_of(sys.argv[2:]))
    elif action == "replace-key":
        replace_key(config, sys.argv[2:])
    else:
        raise ValueError("Expected prepare, preflight, release, deploy, catch-up-castles, record-blitz-roster, open-blitz-season or replace-key")

"""What the box shows of a change of season, as JSON. It reads and changes nothing.

    python3 - RUN_DIRECTORY BACKUP < box-facts.py
"""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import time
from urllib.request import Request, urlopen

LOGS = Path("/opt/athanor/logs")
COSIGNER_CONFIG = "/etc/payout-cosigner/config.json"
OPERATOR_TOKEN = "/opt/athanor/operator-token"
BACKUP_UNITS = [f"/etc/systemd/system/shard-backup.{kind}" for kind in ("service", "timer")]
BACKUP_SUCCEEDED = "/var/lib/shard-backup/succeeded"
ALERTS_WEBHOOK = "/etc/payout-cosigner/discord-webhook"
ALERTS_CHECKED = "/var/lib/payout-cosigner/alerts-checked"
ALERTS_FRESH_SECONDS = 120
BACKUPS = Path("/opt/athanor/backups")
CHECKOUT = Path("/opt/eternum")


def facts(directory, backup):
    beside = directory.with_name(f"{directory.name}-beside")
    settings = env(directory)
    return {
        "chain": settings.get("CHAIN_ID"),
        "initialized": (directory / "data/initialized.json").exists(),
        "writesClosed": bool(settings) and exists(volume_file(settings["SHARD_NAME"], "public-config", "writes-closed")),
        "head": latest_block(settings),
        "osCopyHead": captured_head(BACKUPS / f"os-check-{settings.get('CHAIN_ID')}"),
        "copyTaken": (read_json(directory.with_name(f"taken-{backup.name}") / "taken.json") or {}).get("backup") == str(backup),
        "copyChain": env(beside).get("CHAIN_ID"),
        "copyRuns": "SHARD_NAME" in env(beside) and running(env(beside)["SHARD_NAME"]) and makes_blocks(env(beside)["RPC_PORT"]),
        "copyEquals": (read_json(beside / "compared.json") or {}).get("backup") == str(backup),
        "removedAfter": sorted(path.stem.removeprefix("teardown-") for path in LOGS.glob("teardown-*.json")
                               if path.stem != f"teardown-{directory.name}" and (read_json(path) or {}).get("backup") == str(backup)),
        "originalKept": directory.with_name(f"{directory.name}-kept").exists(),
        "cosignerChains": [shard["chainId"] for shard in (as_root_json(COSIGNER_CONFIG) or {}).get("shards", [])],
        "checkoutChanges": checkout_changes(),
        "missing": [path for path in (OPERATOR_TOKEN, COSIGNER_CONFIG) if not exists(path)],
        "backupUnits": backup_units_hash(),
        "backupTimerActive": as_root("systemctl", "is-active", "--quiet", "shard-backup.timer").returncode == 0,
        "backedUpSinceInstalled": as_root("test", BACKUP_SUCCEEDED, "-nt", BACKUP_UNITS[0]).returncode == 0,
        "alertsWebhook": exists(ALERTS_WEBHOOK),
        "alertsTimerActive": as_root("systemctl", "is-active", "--quiet", "payout-alerts.timer").returncode == 0,
        "alertsChecked": touched_within(ALERTS_CHECKED, ALERTS_FRESH_SECONDS),
        "operatorTokenHash": operator_token_hash(),
        "freeGigabytes": shutil.disk_usage("/opt/athanor").free // 10**9,
        "availableMemoryGigabytes": available_memory() // 10**9,
    }


def env(directory):
    path = directory / ".env"
    if not path.exists():
        return {}
    return dict(line.split("=", 1) for line in path.read_text().splitlines() if "=" in line)


def latest_block(settings):
    if not settings:
        return None
    question = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "starknet_blockNumber", "params": []})
    answer = as_root("docker", "exec", f"{settings['SHARD_NAME']}-madara-1", "curl", "-s", "-m", "10", "-H",
                     "content-type: application/json", "-d", question, "http://127.0.0.1:9944/rpc/v0_10_2")
    return json.loads(answer.stdout)["result"] if answer.returncode == 0 else None


def captured_head(folder):
    if (as_root_json(folder / "restore-test/result.json") or {}).get("passed") is not True:
        return None
    return as_root_json(folder / "capture.json")["chain"]["head"]["block_number"]


def read_json(path):
    return json.loads(path.read_text()) if path.exists() else None


def as_root(*command):
    return subprocess.run(["sudo", "-n", *command], capture_output=True, text=True)


def exists(path):
    return as_root("test", "-e", path).returncode == 0


def as_root_json(path):
    return json.loads(as_root("cat", str(path)).stdout) if exists(str(path)) else None


def backup_units_hash():
    units = as_root("cat", *BACKUP_UNITS)
    return hashlib.sha256(units.stdout.encode()).hexdigest() if units.returncode == 0 else None


def touched_within(path, seconds):
    touched = as_root("stat", "--format=%Y", path)
    return touched.returncode == 0 and time.time() - int(touched.stdout) < seconds


def checkout_changes():
    if not exists(CHECKOUT / ".git"):
        return []
    changed = as_root("git", "--no-optional-locks", "-C", str(CHECKOUT), "diff", "--name-only", "HEAD")
    changed.check_returncode()
    return changed.stdout.splitlines()


def operator_token_hash():
    if not exists(OPERATOR_TOKEN):
        return None
    return hashlib.sha256(as_root("cat", OPERATOR_TOKEN).stdout.rstrip("\n").encode()).hexdigest()


def volume_file(project, volume, name):
    return f"/var/lib/docker/volumes/{project}_{volume}/_data/{name}"


def running(project):
    listed = as_root("docker", "ps", "--quiet", "--filter", f"name={project}-madara-1")
    listed.check_returncode()
    return bool(listed.stdout.strip())


def makes_blocks(port, seconds=60):
    heads = set()
    for _ in range(seconds):
        try:
            heads.add(block_number(port))
        except (OSError, KeyError, ValueError):
            pass
        if len(heads) > 1:
            return True
        time.sleep(1)
    return False


def block_number(port):
    question = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "starknet_blockNumber", "params": []}).encode()
    request = Request(f"http://127.0.0.1:{port}/rpc/v0_10_2", question, {"Content-Type": "application/json"})
    with urlopen(request, timeout=10) as response:
        return json.load(response)["result"]


def available_memory():
    line = next(line for line in Path("/proc/meminfo").read_text().splitlines() if line.startswith("MemAvailable:"))
    return int(line.split()[1]) * 1024


if __name__ == "__main__":
    print(json.dumps(facts(Path(sys.argv[1]), Path(sys.argv[2]))))

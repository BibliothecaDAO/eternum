"""What the box shows of a change of season, as JSON. It reads and changes nothing.

    python3 - RUN_DIRECTORY BACKUP < box-facts.py
"""
import json
from pathlib import Path
import shutil
import subprocess
import sys

LOGS = Path("/opt/athanor/logs")
COSIGNER_CONFIG = "/etc/payout-cosigner/config.json"


def facts(directory, backup):
    beside = directory.with_name(f"{directory.name}-beside")
    settings = env(directory)
    return {
        "chain": settings.get("CHAIN_ID"),
        "initialized": (directory / "data/initialized.json").exists(),
        "writesClosed": bool(settings) and exists(volume_file(settings["SHARD_NAME"], "public-config", "writes-closed")),
        "copyPassed": (as_root_json(backup / "restore-test/result.json") or {}).get("passed") is True,
        "copyChain": env(beside).get("CHAIN_ID"),
        "copyRuns": "SHARD_NAME" in env(beside) and running(env(beside)["SHARD_NAME"]),
        "copyEquals": (read_json(beside / "compared.json") or {}).get("backup") == str(backup),
        "removedAfter": sorted(path.stem.removeprefix("teardown-") for path in LOGS.glob("teardown-*.json")
                               if path.stem != f"teardown-{directory.name}" and (read_json(path) or {}).get("backup") == str(backup)),
        "cosignerChains": [shard["chainId"] for shard in (as_root_json(COSIGNER_CONFIG) or {}).get("shards", [])],
        "freeGigabytes": shutil.disk_usage("/opt/athanor").free // 10**9,
        "availableMemoryGigabytes": available_memory() // 10**9,
    }


def env(directory):
    path = directory / ".env"
    if not path.exists():
        return {}
    return dict(line.split("=", 1) for line in path.read_text().splitlines() if "=" in line)


def read_json(path):
    return json.loads(path.read_text()) if path.exists() else None


def as_root(*command):
    return subprocess.run(["sudo", "-n", *command], capture_output=True, text=True)


def exists(path):
    return as_root("test", "-e", path).returncode == 0


def as_root_json(path):
    return json.loads(as_root("cat", str(path)).stdout) if exists(str(path)) else None


def volume_file(project, volume, name):
    return f"/var/lib/docker/volumes/{project}_{volume}/_data/{name}"


def running(project):
    listed = as_root("docker", "ps", "--quiet", "--filter", f"name={project}-madara-1")
    listed.check_returncode()
    return bool(listed.stdout.strip())


def available_memory():
    line = next(line for line in Path("/proc/meminfo").read_text().splitlines() if line.startswith("MemAvailable:"))
    return int(line.split()[1]) * 1024


if __name__ == "__main__":
    print(json.dumps(facts(Path(sys.argv[1]), Path(sys.argv[2]))))

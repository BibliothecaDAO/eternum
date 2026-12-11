#!/usr/bin/env python3
"""Build and deploy this checkout, then prove the shard's classes and schema before activation.

    python3 deploy/athanor/scripts/operator-command.py deploy ENVIRONMENT DIRECTORY

The committed deploy/release/ENVIRONMENT.json holds the shard identity and sizing. DIRECTORY retains its data.
"""
from contextlib import redirect_stdout, redirect_stderr
import time
import traceback
from urllib.error import HTTPError
import json
import os
import re
from pathlib import Path
import subprocess
import sys
import shutil

import shard
from revision import deployment_revision
from directory import wait_for_identity, HeraldIdentityRefused
from service_requests import identity_service_base, service_json

ENVIRONMENTS = shard.ROOT / "deploy/release"
HERALD_PORT_KEYS = {"ts": "HERALD_PORT", "rs": "HERALD_RS_PORT"}
PUBLIC_HERALD_PORT = "8081"
STANDBY_HERALD_PORT = "8082"
INPUTS = ("shard_name", "public_rpc_url", "public_herald_url",
          "player_capacity", "l2_gas_bound")


def ignore_stage(_stage):
    pass


def main(environment, directory, report_stage=ignore_stage):
    report_stage("prepare")
    target = deployment_target(environment, directory)
    inputs = load_inputs(environment)
    deployment_revision(target["environment"])
    with shard.isolated_stack_lock(f"deploy {environment}"):
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        inputs["chain_id"] = chain_identity(directory, target["environment"])
        report_stage("build images")
        release = shard.build_images()
        restart_unfinished(directory, inputs, release, report_stage)
        write_build(directory, release)
        report_stage("prepare")
        herald_ports = served_herald_ports(directory)
        (directory / ".env").write_text(render_environment(inputs, (directory / "images.env").read_text(), herald_ports))
        check_operator_approval()
        refuse_unregistrable_release(directory, report_stage)
        start(directory, inputs, report_stage)
        publish_releases(directory, inputs, report_stage)
        report_stage("verify facts")
        differences = release_differences(release, deployed_manifest(directory / "data"))
        if not differences:
            remove_unused_checkouts()
    if differences:
        print(f"{environment} does not run commit {release['commit']}:", *differences, sep="\n  ", file=sys.stderr)
        return 1
    print(f"{environment} runs commit {release['commit']}")
    return 0


def remove_unused_checkouts():
    for checkout in (Path.home() / "cairo-suite").glob("first-release-*"):
        if (re.fullmatch(r"first-release-[0-9a-f]{7,40}", checkout.name)
                and checkout.is_dir() and not checkout.is_symlink() and checkout.resolve() != shard.ROOT.resolve()):
            shutil.rmtree(checkout)


def chain_identity(directory, environment):
    if (directory / ".env").exists():
        return shard.run_identity(directory)["chain_id"]
    return f"{environment.upper()}_{time.time_ns():x}"


def load_inputs(environment):
    path = ENVIRONMENTS / f"{environment}.json"
    if not committed(path):
        raise ValueError(f"{path.relative_to(shard.ROOT)} is not committed: an environment's inputs are reviewed in the "
                         "repository before they deploy")
    inputs = json.loads(path.read_text())
    missing = [key for key in INPUTS if key not in inputs]
    if missing:
        raise ValueError(f"{environment}.json lacks {', '.join(missing)}")
    targets = json.loads((shard.ROOT / "deploy/first/environments.json").read_text())
    target = next((value for value in targets.values() if value["environment"] == environment), None)
    if target is None:
        raise ValueError("Unknown deployment environment")
    inputs["guardian_url"] = target["origin"] + "/api/guardian"
    identity_service_base(inputs["guardian_url"])
    return inputs


def committed(path):
    """Tracked by git and unchanged from HEAD."""
    def succeeds(*command):
        return subprocess.run(["git", *command], cwd=shard.ROOT, capture_output=True).returncode == 0
    return succeeds("ls-files", "--error-unmatch", str(path)) and succeeds("diff", "--quiet", "HEAD", "--", str(path))


class DeploymentRefused(RuntimeError):
    pass


def deployment_target(environment, directory):
    targets = json.loads((shard.ROOT / "deploy/first/environments.json").read_text())
    target = next(value for value in targets.values() if value["environment"] == environment)
    if directory.resolve() != Path(target["runDirectory"]).resolve():
        raise DeploymentRefused(f"Run directory must be {target['runDirectory']}; data was not overwritten")
    return target


def recorded_chain(directory):
    try:
        manifest = json.loads((directory / "data/native-world.json").read_text())
        chain = manifest["shard"]["chainId"]
        if not isinstance(chain, str) or not re.fullmatch(r"0x[0-9a-fA-F]+", chain):
            raise ValueError()
        return chain
    except (OSError, ValueError, KeyError, TypeError):
        raise DeploymentRefused("Run directory has no readable chain identity; data was not overwritten") from None


def is_deployment_log(path):
    return path.name.startswith("deploy-") and path.suffix == ".log"


INCOMPLETE = "initialization is incomplete"


def restart_unfinished(directory, inputs, release, report_stage):
    chain = "0x" + inputs["chain_id"].encode("ascii").hex()
    if not (directory.exists() and any(not is_deployment_log(path) for path in directory.iterdir())):
        return
    recorded = recorded_chain(directory)
    if not same(recorded, chain):
        raise DeploymentRefused(f"Run directory records chain {recorded}, configured chain is {chain}; data was not overwritten")
    differences = unfinished_differences(directory / "data", inputs, release)
    if not differences:
        return
    if differences != [INCOMPLETE]:
        raise DeploymentRefused("Shard cannot be reinitialized: " + "; ".join(differences))
    report_stage("restart unfinished shard")
    subprocess.run([*compose(directory), "down", "--volumes"], check=True, stdout=sys.stdout, stderr=sys.stderr)
    for path in directory.iterdir():
        if is_deployment_log(path):
            continue
        if path.is_dir():
            shutil.rmtree(path)
        else:
            path.unlink()


def unfinished_differences(data, inputs, release):
    required = ("native-world.json", "initialized.json", "init-configuration.json", "host-keys.json",
                "host-accounts.json", "vrf-key.json", "gameplay-contracts.json", "chain-config.yaml", "harness.env")
    if not all((data / name).exists() for name in required):
        return [INCOMPLETE]
    manifest = deployed_manifest(data)
    if "native" not in manifest:
        return [INCOMPLETE]
    config = json.loads((data / "init-configuration.json").read_text())
    expected = {"shard": inputs["chain_id"].lower().replace("_", "-"), "chain_id": inputs["chain_id"],
                "guardian_url": inputs["guardian_url"], "l2_gas_bound": inputs["l2_gas_bound"]}
    differences = [] if config == expected else ["shard identity or play bound differs"]
    if not same(manifest["shard"].get("chainId"), "0x" + inputs["chain_id"].encode("ascii").hex()):
        differences.append("chain identity differs")
    guardian = shard.read_guardian_identity(inputs["guardian_url"])
    if not same(manifest.get("shard", {}).get("guardianPublicKey"), guardian["guardianPublicKey"]):
        differences.append("guardian identity differs")
    # The next release continues the running shard: init registers it. Any other release difference replaces it.
    table = [] if is_next_release(release, manifest) else release_table_differences(release, manifest)
    return differences + table + fixed_differences(release, manifest)


def write_build(directory, release):
    for name in ("compose.yml", "backup.py", "stack_lock.py", "operator_token.py"):
        shutil.copyfile(shard.ROOT / "deploy/shard" / name, directory / name)
    (directory / "images.env").write_text("".join(
        f"SHARD_{name.upper()}_IMAGE={digest}\n" for name, digest in release["images"].items()))
    shard.write_json(directory / "release.json", release)


def herald_ports(serving):
    return {key: PUBLIC_HERALD_PORT if herald == serving else STANDBY_HERALD_PORT for herald, key in HERALD_PORT_KEYS.items()}


def served_herald_ports(directory):
    path = directory / ".env"
    values = dict(line.split("=", 1) for line in path.read_text().splitlines() if "=" in line) if path.exists() else {}
    return {key: values.get(key, default) for key, default in herald_ports("ts").items()}


def render_environment(inputs, images, served_ports=None):
    values = {
        "SHARD_NAME": inputs["shard_name"], "CHAIN_ID": inputs["chain_id"], "GUARDIAN_URL": inputs["guardian_url"],
        "PUBLIC_RPC_URL": inputs["public_rpc_url"], "PUBLIC_HERALD_URL": inputs["public_herald_url"],
        "BLOCK_TIME": inputs["block_time"],
        "L2_GAS_BOUND": inputs["l2_gas_bound"],
        "PLAYER_CAPACITY": inputs["player_capacity"],
        # Each environment sizes its shard: a small staging playtest, a large perf or production shard.
        "HOST_UID": os.getuid(), "HOST_GID": os.getgid(),
        **(served_ports or herald_ports("ts")),
    }
    return images.rstrip("\n") + "\n" + "".join(f"{key}={value}\n" for key, value in values.items())


def compose(directory):
    return [*shard.DOCKER, "compose", "--project-directory", str(directory)]


def check_operator_approval():
    if not os.environ.get("OPERATOR_TOKEN"):
        raise ValueError("Official deployment needs the protected operator credential wrapper")



def refuse_unregistrable_release(directory, report_stage=ignore_stage):
    report_stage("check release")
    try:
        subprocess.run([*compose(directory), "run", "--rm", "--no-deps", "init", "preflight"],
                       check=True, stdout=sys.stdout, stderr=sys.stderr)
    except subprocess.CalledProcessError:
        raise DeploymentRefused(f"The deployer refuses this release on the running shard; read "
                                f"{directory / 'data'}/release-preflight.log. No service was stopped") from None


def start(directory, config, report_stage=ignore_stage):
    # Materialize the protected file before Compose creates the RPC container's file bind.
    report_stage("prepare")
    subprocess.run([*compose(directory), "run", "--rm", "--no-deps", "prepare"], check=True, stdout=sys.stdout, stderr=sys.stderr)
    report_stage("start Herald")
    subprocess.run([*compose(directory), "up", "-d", "herald", "herald-rs", "metrics"], check=True, stdout=sys.stdout, stderr=sys.stderr)
    report_stage("wait for Herald identity")
    wait_for_identity(config)
    report_stage("start services")
    subprocess.run([*compose(directory), "up", "-d"], check=True, stdout=sys.stdout, stderr=sys.stderr)
    report_stage("initialise")
    subprocess.run([*compose(directory), "wait", "init"], check=True, stdout=sys.stdout, stderr=sys.stderr)
    code = subprocess.check_output([*compose(directory), "ps", "--all", "--format", "{{.ExitCode}}", "init"],
                                   text=True, stderr=subprocess.PIPE).strip()
    if code != "0":
        raise RuntimeError(f"initialization exited {code}; read {directory / 'data'}/*.log")



def publish_releases(directory, config, report_stage=ignore_stage):
    """Herald reads the shard's manifest once, when it starts, and init may register a release after that: Herald
    restarts from the published manifest until its /manifest maps every release the shard holds, from the one its chain
    began at (a fresh chain begins at the current release) to its current one."""
    report_stage("publish releases")
    native = json.loads((directory / "data/native-world.json").read_text())["native"]
    if served_releases(config) != native["releases"]:
        subprocess.run([*compose(directory), "up", "-d", "--no-deps", "--force-recreate", "herald", "herald-rs"],
                       check=True, stdout=sys.stdout, stderr=sys.stderr)
        wait_for_identity(config)
    served = served_releases(config)
    releases = sorted({*map(int, native["releases"]), native["releaseId"]})
    unpublished = [release for release in releases
                   if served.get(str(release), {}).get("schema") != native["activeSchema"]]
    if served != native["releases"] or unpublished:
        raise RuntimeError(f"Herald does not publish releases {unpublished or sorted(map(int, native['releases']))}")


def served_releases(config):
    return service_json(config["public_herald_url"].rstrip("/") + "/manifest", timeout=10).get("releases", {})


def deployed_manifest(data):
    return json.loads((data / "native-world.json").read_text())


def same(left, right):
    return left is not None and right is not None and int(str(left), 16) == int(str(right), 16)


def release_differences(release, manifest):
    """Every way the deployed shard differs from the release it was deployed from."""
    return release_table_differences(release, manifest) + fixed_differences(release, manifest)


def is_next_release(release, manifest):
    """The image ships the release after the shard's: init registers it on the running shard, and the fixed parts
    (schema, Games, verifier and account classes) must still match."""
    return release["releaseId"] == manifest["native"]["releaseId"] + 1


def release_table_differences(release, manifest):
    """What a registered release replaces: its id, its logic classes and its migration."""
    native, classes = manifest["native"], release["classes"]
    differences = []
    if native["releaseId"] != release["releaseId"]:
        differences.append(f"release id {native['releaseId']}, release has {release['releaseId']}")
    for name in sorted(set(native["logic"]) | set(classes["logic"])):
        if not same(native["logic"].get(name), classes["logic"].get(name)):
            differences.append(f"{name} class {native['logic'].get(name)}, release has {classes['logic'].get(name)}")
    if not same(native.get("migrationClassHash"), release["migrationClassHash"]):
        differences.append(f"migration class {native.get('migrationClassHash')}, release has "
                           f"{release['migrationClassHash']}")
    return differences


def fixed_differences(release, manifest):
    """What no release changes on a running shard: its schema, its Games, verifier and account classes."""
    native, classes = manifest["native"], release["classes"]
    differences = []
    if native["activeSchema"] != release["schema"]:
        differences.append(f"schema {native['activeSchema']}, release has {release['schema']}")
    if not same(native["gamesClassHash"], classes["games"]):
        differences.append(f"Games class {native['gamesClassHash']}, release has {classes['games']}")
    if not same(native.get("verifierClassHash"), classes.get("verifier")):
        differences.append(f"verifier class {native.get('verifierClassHash')}, release has {classes.get('verifier')}")
    if not same(manifest["shard"].get("accountClassHash"), classes["account"]):
        differences.append(f"account class {manifest['shard'].get('accountClassHash')}, release has {classes['account']}")
    return differences


STAGES = (
    "build images", "restart unfinished shard", "prepare", "check release", "start Herald", "wait for Herald identity",
    "start services", "initialise", "publish releases", "verify facts",
)


def write_failure(error):
    detail = traceback.format_exc()
    if isinstance(error, subprocess.CalledProcessError):
        for output in (error.stdout, error.stderr):
            if output:
                detail += output.decode("utf8", errors="replace") if isinstance(output, bytes) else output
    for key in ("OPERATOR_TOKEN", "DEPLOYER_PRIVATE_KEY"):
        if os.environ.get(key):
            detail = detail.replace(os.environ[key], "[redacted]")
    print(detail, file=sys.stderr)


def failure_report(error, stage):
    detail = str(error) if isinstance(error, DeploymentRefused) else None
    status = error.code if isinstance(error, HTTPError) else None
    if isinstance(error, HeraldIdentityRefused):
        status = error.status
    code = getattr(error, "service_code", None) or type(error).__name__
    message = f"Shard deployment stopped at {stage}; HTTP {status if status is not None else 'n/a'}; code {code}."
    if detail:
        message += " " + detail
    return {"kind": "shard-deployment-refused", "message": message, "status": status, "error": code}


def run(environment, directory):
    stage = "prepare"
    restarted = False
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    log_path = directory / f"deploy-{time.time_ns()}.log"
    descriptor = os.open(log_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)

    def report_stage(name):
        nonlocal stage, restarted
        if name not in STAGES:
            raise ValueError("Unknown deployment stage")
        stage = name
        restarted = restarted or name == "restart unfinished shard"
        print(json.dumps({"stage": stage}), flush=True)

    outcome = {"kind": "shard-deployment-complete", "log": str(log_path)}
    code = 0
    with os.fdopen(descriptor, "w", buffering=1) as log, redirect_stdout(log), redirect_stderr(log):
        try:
            if main(environment, directory, report_stage):
                raise RuntimeError("Shard deployment check failed")
        except Exception as error:
            write_failure(error)
            outcome.update(failure_report(error, stage))
            code = 1
    outcome.update(stage=stage, restarted=restarted)
    print(json.dumps(outcome))
    return code


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    raise SystemExit(run(sys.argv[1], Path(sys.argv[2]).resolve()))

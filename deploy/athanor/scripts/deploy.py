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
NODE_COPIES = Path("/backup")
OFFSITE_BUCKET = Path("/etc/shard-backup/bucket.json")
OWNER_KEY = Path("/etc/shard-backup/owner.pub")
INPUTS = ("shard_name", "public_rpc_url", "public_herald_url",
          "player_capacity", "l2_gas_bound", *shard.SERVICE_KEYS)


def ignore_stage(_stage):
    pass


def main(environment, directory, report_stage=ignore_stage):
    report_stage("prepare")
    target = deployment_target(environment, directory)
    inputs = load_inputs(environment)
    deployment_revision(target["environment"])
    keep_a_copy_the_running_node_opens(target, directory, report_stage)
    with shard.isolated_stack_lock(f"deploy {environment}"):
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        inputs["chain_id"] = chain_identity(directory, target)
        if not holds_a_chain(directory):
            refuse_second_genesis(identity_service_base(inputs["guardian_url"]), inputs["chain_id"])
        report_stage("build images")
        release = shard.build_images()
        refuse_unrecorded_storage(inputs["chain_id"], release["images"]["init"], report_stage)
        refuse_unrecorded_release(inputs["chain_id"], directory / "data", release, report_stage)
        restart_unfinished(directory, inputs, release, report_stage)
        write_build(directory, release)
        report_stage("prepare")
        (directory / ".env").write_text(render_environment(inputs, (directory / "images.env").read_text()))
        check_operator_approval()
        refuse_unregistrable_release(directory, report_stage)
        move_history(directory, report_stage)
        start(directory, inputs, report_stage)
        publish_releases(directory, inputs, report_stage)
        refuse_unprovable_blocks(directory, report_stage)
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


def chain_identity(directory, target):
    if (directory / ".env").exists():
        return shard.run_identity(directory)["chain_id"]
    return target["chainName"]


def refuse_second_genesis(identity_service, name):
    listed = service_json(identity_service + "/directory")["shard"]
    if listed and same(listed["chainId"], chain_felt(name)):
        raise DeploymentRefused(f"{name} is open to players, and a chain is made once: bring its backup back "
                                "with pnpm run restore. Nothing was removed")


def chain_felt(name):
    return "0x" + name.encode("ascii").hex()


def load_inputs(environment):
    path = ENVIRONMENTS / f"{environment}.json"
    if not committed(path):
        raise ValueError(f"{path.relative_to(shard.ROOT)} is not committed: an environment's inputs are reviewed in the "
                         "repository before they deploy")
    inputs = json.loads(path.read_text())
    missing = [key for key in INPUTS if key not in inputs]
    if missing:
        raise ValueError(f"{environment}.json lacks {', '.join(missing)}")
    target = environment_target(environment)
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


def environment_target(environment):
    targets = json.loads((shard.ROOT / "deploy/first/environments.json").read_text())
    target = next((value for value in targets.values() if value["environment"] == environment), None)
    if target is None:
        raise ValueError("Unknown deployment environment")
    return target


def deployment_target(environment, directory):
    target = environment_target(environment)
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


def holds_a_chain(directory):
    return directory.exists() and any(not is_deployment_log(path) for path in directory.iterdir())


def is_deployment_log(path):
    return path.name.startswith("deploy-") and path.suffix == ".log"


INCOMPLETE = "initialization is incomplete"


def restart_unfinished(directory, inputs, release, report_stage):
    chain = chain_felt(inputs["chain_id"])
    if not holds_a_chain(directory):
        return
    recorded = recorded_chain(directory)
    if not same(recorded, chain):
        raise DeploymentRefused(f"Run directory records chain {recorded}, configured chain is {chain}; data was not overwritten")
    differences = unfinished_differences(directory / "data", inputs, release)
    if not differences:
        return
    if differences != [INCOMPLETE]:
        raise DeploymentRefused("Shard cannot be reinitialized: " + "; ".join(differences))
    refuse_second_genesis(identity_service_base(inputs["guardian_url"]), inputs["chain_id"])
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
                "host-accounts.json", "vrf-key.json", "chain-config.yaml")
    if not all((data / name).exists() for name in required):
        return [INCOMPLETE]
    manifest = deployed_manifest(data)
    if "native" not in manifest:
        return [INCOMPLETE]
    config = json.loads((data / "init-configuration.json").read_text())
    expected = {"shard": inputs["chain_id"].lower().replace("_", "-"), "chain_id": inputs["chain_id"],
                "guardian_url": inputs["guardian_url"], "l2_gas_bound": inputs["l2_gas_bound"]}
    differences = [] if config == expected else ["shard identity or play bound differs"]
    if not same(manifest["shard"].get("chainId"), chain_felt(inputs["chain_id"])):
        differences.append("chain identity differs")
    grown = [difference for shipped in release["releases"] for difference in schema_differences(shipped, manifest)]
    return differences + line_differences(release, manifest) + grown


def write_build(directory, release):
    for name in ("compose.yml", "backup.py", "offsite.py", "stack_lock.py", "operator_token.py"):
        shutil.copyfile(shard.ROOT / "deploy/shard" / name, directory / name)
    (directory / "images.env").write_text("".join(
        f"SHARD_{name.upper()}_IMAGE={digest}\n" for name, digest in release["images"].items()))
    shard.write_json(directory / "release.json", release)


def render_environment(inputs, images):
    values = {
        "SHARD_NAME": inputs["shard_name"], "CHAIN_ID": inputs["chain_id"], "GUARDIAN_URL": inputs["guardian_url"],
        "PUBLIC_RPC_URL": inputs["public_rpc_url"], "PUBLIC_HERALD_URL": inputs["public_herald_url"],
        "BLOCK_TIME": inputs["block_time"],
        "L2_GAS_BOUND": inputs["l2_gas_bound"],
        "LAUNCHER_PUBLIC_KEY": inputs["launcher_public_key"], "RELAY_PUBLIC_KEY": inputs["relay_public_key"],
        "PLAYER_CAPACITY": inputs["player_capacity"],
        # Each environment sizes its shard: a small staging playtest, a large perf or production shard.
        "HOST_UID": os.getuid(), "HOST_GID": os.getgid(),
    }
    return images.rstrip("\n") + "\n" + "".join(f"{key}={value}\n" for key, value in values.items())


def compose(directory):
    return [*shard.DOCKER, "compose", "--project-directory", str(directory)]


def check_operator_approval():
    if not os.environ.get("OPERATOR_TOKEN"):
        raise ValueError("Official deployment needs the protected operator credential wrapper")


def refuse_unrecorded_storage(chain, init_image, report_stage=ignore_stage):
    report_stage("check storage")
    try:
        subprocess.run([*shard.DOCKER, "run", "--rm", "--network", "none", "--entrypoint", "bun", init_image,
                        "contracts/l3/world-native/scripts/stored-layouts.ts", "--recorded", chain],
                       check=True, stdout=sys.stdout, stderr=sys.stderr)
    except subprocess.CalledProcessError:
        raise DeploymentRefused(f"contracts/l3/stored-layouts/{chain}.json does not record the storage this commit ships; "
                                "the log says what to do. Nothing was changed") from None


CHAIN_RECORDS = "contracts/l3/stored-layouts"


def record_key(name):
    line = (shard.ROOT / "deploy/release/native-release.ts").read_text()
    return re.search(rf'export const {name} = "([^"]+)";', line).group(1)


def chain_record(chain):
    record = shard.ROOT / CHAIN_RECORDS / f"{chain}.json"
    return json.loads(record.read_text()) if record.exists() else {}


def recorded_release(chain):
    return chain_record(chain).get(record_key("REGISTERED"))


def recorded_schemas(chain):
    return chain_record(chain).get(record_key("SCHEMAS_RUN"), [])


def registered_release(data):
    manifest = data / "native-world.json"
    if not manifest.exists():
        return None
    registered = json.loads(manifest.read_text()).get("native", {}).get("releases", {})
    return max(map(int, registered), default=None)


def refuse_unrecorded_release(chain, data, release, report_stage=ignore_stage):
    report_stage("check registered release")
    registered = registered_release(data)
    after = max([*([] if registered is None else [registered]), *(shipped["releaseId"] for shipped in release["releases"])],
                default=None)
    recorded = recorded_release(chain)
    if recorded != after:
        raise DeploymentRefused(
            f"{chain} has registered releases up to {registered} and this deploy leaves it at {after}, but "
            f"{CHAIN_RECORDS}/{chain}.json records {recorded}: land the record of what this deploy registers first "
            f"(bun contracts/l3/world-native/scripts/stored-layouts.ts --registered {chain} {after}). Nothing was changed")
    unrecorded = sorted({shipped["schema"] for shipped in release["releases"]} - set(recorded_schemas(chain)))
    if unrecorded:
        raise DeploymentRefused(
            f"This deploy brings schema {', '.join(unrecorded)}, which {CHAIN_RECORDS}/{chain}.json does not list among "
            f"the schemas {chain} runs, so the landing gate would stop proving the code still reads its rows: land the "
            f"record first (bun contracts/l3/world-native/scripts/stored-layouts.ts --registered {chain} {after}). "
            "Nothing was changed")


def refuse_unregistrable_release(directory, report_stage=ignore_stage):
    report_stage("check release")
    try:
        subprocess.run([*compose(directory), "run", "--rm", "--no-deps", "init", "preflight"],
                       check=True, stdout=sys.stdout, stderr=sys.stderr)
    except subprocess.CalledProcessError:
        raise DeploymentRefused(f"The deployer refuses this release on the running shard; read "
                                f"{directory / 'data'}/release-preflight.log. No service was stopped") from None


def move_history(directory, report_stage=ignore_stage):
    """The new Herald moves the recorded events to its tables while the old one still serves, so its first start has
    only the last of them to move."""
    if not running(directory, "herald"):
        return
    report_stage("move history")
    subprocess.run([*compose(directory), "run", "--rm", "--no-deps", "history"],
                   check=True, stdout=sys.stdout, stderr=sys.stderr)


HANDOVER_SECONDS = 180
LAST_ANSWERS_SECONDS = 15


def running(directory, service):
    return subprocess.check_output([*compose(directory), "ps", "--quiet", "--no-trunc", "--status", "running", service], text=True).split()


def container(name, field):
    return subprocess.check_output([*shard.DOCKER, "inspect", "--format", "{{" + field + "}}", name], text=True).strip()


def pinned_node_image():
    return re.search(r"^x-madara-image: &madara-image (\S+)$", (shard.ROOT / "deploy/shard/compose.yml").read_text(),
                     re.MULTILINE).group(1)


def node_on_another_image(directory):
    """The node's container, running or stopped, when it holds another image than this checkout pins. A newer image
    migrates the chain's database on its first start, after which the node it replaced can no longer open it."""
    if not (directory / ".env").exists():
        return None
    listed = subprocess.check_output([*compose(directory), "ps", "--all", "--quiet", "--no-trunc", "madara"], text=True)
    node = next(iter(listed.split()), None)
    return node if node and container(node, ".Config.Image") != pinned_node_image() else None


def keep_a_copy_the_running_node_opens(target, directory, report_stage=ignore_stage):
    """Before another node image opens the production chain, a copy the running node opens is captured and
    restore-tested on its image, captured again when that test fails (backup.py keep), so the way back is proven before
    anything changes, then sent off the box under its own name, which the bucket keeps for ever. The dev chain keeps no
    copy: its node stops and the new image opens the same volume. backup.py takes the box lock itself, so this runs
    before the deployment takes it."""
    node = node_on_another_image(directory) if target["environment"] == "production" else None
    if not node:
        return
    report_stage("keep a copy for the running node")
    project = shard.run_identity(directory)["project"]
    copy = NODE_COPIES / f"{project}-before-node-{node[:12]}"
    run_backup("keep", project, str(directory / "data"), str(copy))
    run_backup("send", str(copy), str(OFFSITE_BUCKET), str(OWNER_KEY))


def run_backup(*command):
    subprocess.run(["sudo", "-n", sys.executable, str(shard.ROOT / "deploy/shard/backup.py"), *command],
                   check=True, stdout=sys.stdout, stderr=sys.stderr)


def replace_node_on_another_image(directory, report_stage=ignore_stage):
    """Classes one node image compiled to native code do not load in another, which would run them on the VM until it
    compiled each again on first use. The running node stops, its compiled classes go, and the initializer's warm-up
    compiles every class for the pinned node before the shard is listed."""
    if not node_on_another_image(directory):
        return
    report_stage("replace the node")
    run_compose(directory, "stop", "madara")
    run_compose(directory, "run", "--rm", "--no-deps", "--entrypoint", "rm", "madara", "-rf", "/data/native_classes")


def start_herald(directory):
    """The Herald that runs is left alone when its service is unchanged, and replaced in place when it is not. One that
    still publishes the port itself is stopped first, since the container that holds the port could not open it, and the
    next one starts at once: that container is ready and `prepare` has run, so neither leaves Herald unanswered longer."""
    if running(directory, "herald"):
        if not running(directory, "herald-port"):
            run_compose(directory, "create", "herald-port")
            run_compose(directory, "rm", "--stop", "--force", "herald")
            run_compose(directory, "up", "-d", "--no-deps", "herald-port", "herald")
        else:
            serving = serving_herald(directory)
            remove_others(directory, serving)
            if serving and not is_current(directory):
                replace_herald(directory)
    run_compose(directory, "up", "-d", "--remove-orphans", "herald", "metrics")


def run_compose(directory, *command):
    subprocess.run([*compose(directory), *command], check=True, stdout=sys.stdout, stderr=sys.stderr)


def is_current(directory):
    """What `up` itself would do. `config --hash` never matches a container that shares another's network: `up` hashes
    the id of the container that holds it, `config` its name. Compose writes its warnings as JSON among the steps."""
    plan = subprocess.check_output([*compose(directory), "--progress", "json", "up", "-d", "--no-deps", "--dry-run", "herald"],
                                   text=True, stderr=subprocess.STDOUT)
    told = [json.loads(line) for line in plan.splitlines() if line.startswith("{")]
    return [step["text"] for step in told if "id" in step] == ["Running"]


def replace_herald(directory):
    """The next Herald starts beside the one that serves, takes its streams and its port over, and the one before exits.
    A next one that does not get there is removed, and the one before serves on. Once the one before has handed over, or
    fell by itself meanwhile, the next one is the only Herald: it is never removed, and Docker restarts it if it fails."""
    before = serving_herald(directory)
    standing = state(before)
    gone = lambda: handed_over(before) or state(before) != standing
    remove_others(directory, before)
    run_compose(directory, "up", "-d", "--no-deps", "--no-recreate", "--scale", "herald=2", "herald")
    [following] = [herald for herald in heralds(directory) if herald != before]
    within(HANDOVER_SECONDS, lambda: gone() or container(following, ".RestartCount") != "0")
    if not gone():
        remove_others(directory, before)
        if not gone():
            raise RuntimeError("The next Herald did not take over; the one before was left as it is. If that one no longer "
                               "answers, stop it and deploy again")
    remove_others(directory, following)
    run_compose(directory, "up", "-d", "--no-deps", "--no-recreate", "herald")


def state(herald):
    return container(herald, ".State.Status"), container(herald, ".State.StartedAt")


def serving_herald(directory):
    """After a deploy cut short two may stand: never the one that handed over, else the older still serves."""
    standing = [herald for herald in heralds(directory)
                if container(herald, ".State.Status") != "exited" and not handed_over(herald)]
    return min(standing, key=lambda herald: container(herald, ".Created"), default=None)


def handed_over(herald):
    """Herald's own word for it since it last started: a container's state cannot tell a handover from a next one that
    failed, and a container started again keeps what it said before."""
    told = subprocess.check_output([*shard.DOCKER, "logs", "--since", container(herald, ".State.StartedAt"), herald],
                                   text=True, stderr=subprocess.DEVNULL)
    return '"event":"herald_handed_over"' in told


def heralds(directory):
    return subprocess.check_output([*compose(directory), "ps", "--all", "--quiet", "--no-trunc", "herald"], text=True).split()


def remove_others(directory, serving):
    for herald in heralds(directory):
        if herald != serving:
            if handed_over(herald):
                within(LAST_ANSWERS_SECONDS, lambda: container(herald, ".State.Status") == "exited")
            subprocess.run([*shard.DOCKER, "logs", "--tail", "50", herald], stdout=sys.stderr, stderr=sys.stderr)
            subprocess.run([*shard.DOCKER, "rm", "--force", herald], check=True, stdout=subprocess.DEVNULL, stderr=sys.stderr)


def within(seconds, reached):
    deadline = time.monotonic() + seconds
    while not (done := reached()) and time.monotonic() < deadline:
        time.sleep(0.2)
    return done


def start(directory, config, report_stage=ignore_stage):
    # Materialize the protected file before Compose creates the RPC container's file bind.
    report_stage("prepare")
    subprocess.run([*compose(directory), "run", "--rm", "--no-deps", "prepare"], check=True, stdout=sys.stdout, stderr=sys.stderr)
    report_stage("start Herald")
    start_herald(directory)
    report_stage("wait for Herald identity")
    wait_for_identity(config)
    if (directory / "data/initialized.json").exists():
        report_stage("bring the chain to the release")
        subprocess.run([*compose(directory), "run", "--rm", "--no-deps", "init", "release"],
                       check=True, stdout=sys.stdout, stderr=sys.stderr)
    replace_node_on_another_image(directory, report_stage)
    report_stage("start services")
    subprocess.run([*compose(directory), "up", "-d", "--remove-orphans"], check=True, stdout=sys.stdout, stderr=sys.stderr)
    report_stage("initialise")
    subprocess.run([*compose(directory), "wait", "init"], check=True, stdout=sys.stdout, stderr=sys.stderr)
    code = subprocess.check_output([*compose(directory), "ps", "--all", "--format", "{{.ExitCode}}", "init"],
                                   text=True, stderr=subprocess.PIPE).strip()
    if code != "0":
        raise RuntimeError(f"initialization exited {code}; read {directory / 'data'}/*.log")


def refuse_unprovable_blocks(directory, report_stage=ignore_stage):
    report_stage("check blocks")
    unchecked = directory / "data" / shard.FIRST_UNCHECKED_BLOCK
    if unchecked.exists():
        raise DeploymentRefused(f"The services run, but the blocks from {unchecked.read_text()} did not pass the proof check; "
                                f"read {directory / 'data' / 'provable-blocks.log'}")



def publish_releases(directory, config, report_stage=ignore_stage):
    """Herald reads the shard's manifest once, when it starts, and init may register a release after that: Herald
    is replaced by one that reads the published manifest, until its /manifest maps every release the shard holds, from the one its chain
    began at (a fresh chain begins at the current release) to its current one."""
    report_stage("publish releases")
    native = json.loads((directory / "data/native-world.json").read_text())["native"]
    if served_releases(config) != native["releases"]:
        replace_herald(directory)
        wait_for_identity(config)
    served = served_releases(config)
    unpublished = [current["releaseId"] for current in native["current"].values()
                   if served.get(str(current["releaseId"]), {}).get("schema") != native["activeSchema"]]
    if served != native["releases"] or unpublished:
        raise RuntimeError(f"Herald does not publish releases {unpublished or sorted(map(int, native['releases']))}")


def served_releases(config):
    return service_json(config["public_herald_url"].rstrip("/") + "/manifest", timeout=10).get("releases", {})


def deployed_manifest(data):
    return json.loads((data / "native-world.json").read_text())


def same(left, right):
    return left is not None and right is not None and int(str(left), 16) == int(str(right), 16)


def release_differences(release, manifest):
    """Every way the deployed shard differs from the releases it was deployed from."""
    return [difference for shipped in release["releases"]
            for difference in [*release_table_differences(shipped, manifest),
                               *schema_differences(shipped, manifest), *games_differences(shipped, manifest)]]


def grown_from():
    """The schemas every row of which the current one still decodes."""
    return list(dict.fromkeys(schema for record in sorted((shard.ROOT / CHAIN_RECORDS).glob("*.json"))
                              for schema in json.loads(record.read_text()).get(record_key("SCHEMAS_RUN"), [])))


def line_differences(release, manifest):
    """The image's releases the shard has not registered must be the next ones: init registers them on the running
    shard. One it has registered must still be what its family runs."""
    registered = manifest["native"]["releases"]
    last = max(map(int, registered))
    coming = [shipped["releaseId"] for shipped in release["releases"] if str(shipped["releaseId"]) not in registered]
    if coming != list(range(last + 1, last + 1 + len(coming))):
        return [f"releases {coming} do not follow release {last}"]
    return [difference for shipped in release["releases"] if str(shipped["releaseId"]) in registered
            for difference in release_table_differences(shipped, manifest)]


def release_table_differences(shipped, manifest):
    """What a registered release replaces: its id, its schema, its logic classes and its migration."""
    native = manifest["native"]
    release_id, logic = shipped["releaseId"], shipped["classes"]["logic"]
    current = native.get("current", {}).get(str(shipped["family"]))
    if current is None:
        return [f"family {shipped['family']} runs no release, release has {release_id}"]
    differences = []
    if current["releaseId"] != release_id:
        differences.append(f"release id {current['releaseId']}, release has {release_id}")
    elif native["releases"][str(release_id)]["schema"] != shipped["schema"]:
        differences.append(f"schema {native['releases'][str(release_id)]['schema']}, release has {shipped['schema']}")
    for name in sorted(set(current["logic"]) | set(logic)):
        if not same(current["logic"].get(name), logic.get(name)):
            differences.append(f"{name} class {current['logic'].get(name)}, release has {logic.get(name)}")
    if not same(current.get("migrationClassHash"), shipped["migrationClassHash"]):
        differences.append(f"migration class {current.get('migrationClassHash')}, release has "
                           f"{shipped['migrationClassHash']}")
    return differences


def schema_differences(release, manifest):
    """What no release changes on a running shard: the rows it holds."""
    active = manifest["native"]["activeSchema"]
    if active in (release["schema"], *grown_from()):
        return []
    return [f"schema {active}, which release schema {release['schema']} did not grow from"]


def games_differences(release, manifest):
    """What the deployer upgrades on a running shard: its Games, with the verifier Games calls."""
    native, classes = manifest["native"], release["classes"]
    differences = []
    if not same(native["gamesClassHash"], classes["games"]):
        differences.append(f"Games class {native['gamesClassHash']}, release has {classes['games']}")
    if not same(native.get("verifierClassHash"), classes.get("verifier")):
        differences.append(f"verifier class {native.get('verifierClassHash')}, release has {classes.get('verifier')}")
    return differences


STAGES = (
    "keep a copy for the running node", "build images", "check storage", "check registered release", "restart unfinished shard", "prepare", "check release", "move history", "start Herald", "wait for Herald identity",
    "bring the chain to the release", "replace the node", "start services", "initialise", "publish releases", "check blocks", "verify facts",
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

"""Back up one shard, prove the copy restores and keep an encrypted copy off the box.

    sudo python3 backup.py quiesce PROJECT
    sudo python3 backup.py reopen PROJECT
    sudo python3 backup.py capture PROJECT DATA_DIR DEST
    sudo python3 backup.py keep PROJECT DATA_DIR DEST
    sudo python3 backup.py restore-test PROJECT DEST
    sudo python3 backup.py verify PROJECT DEST
    sudo python3 backup.py restore PROJECT CHAIN_ID DATA_DIR DEST
    sudo python3 backup.py compare PROJECT COPY_PROJECT DEST
    sudo python3 backup.py send DEST BUCKET_FILE PUBLIC_KEY
    sudo python3 backup.py hourly PROJECT DATA_DIR ROOT BUCKET_FILE PUBLIC_KEY
    python3 backup.py fetch NAME BUCKET_FILE DEST

PROJECT is the shard's compose project and DATA_DIR its private data directory (the package's SHARD_DATA). Capture
writes DEST once: Herald's Postgres hot (a base backup plus a dump), the chain's volume, the private VRF key, the data
directory, the images every service runs and checksums of all of it, then `capture.json`. The node is never stopped. It
is frozen while its files are hard-linked, milliseconds of work between two Docker calls that take longer on a busy
machine (`frozen_seconds` in capture.json has the total), then runs on while the links are archived: RocksDB never
rewrites a table file and only appends to its logs, so the links, with each log cut to its length at the freeze, are the
database a killed node leaves. The node refuses it when the freeze fell between writing a block's state and publishing
the block, which only a restore test shows. Restore-test brings the copy up in scratch containers without a network,
waits for the restored node to make a block, compares its block at the captured head with the one the node served when
it was captured, restores both Postgres copies, and writes `restore-test/result.json`; it exits non-zero unless
everything matches. It needs nothing of the shard itself, so it runs on any machine with Docker, the box being lost or
not.

Keep is capture and restore-test made safe to run again: it captures DEST unless a capture finished there, tests the
restore unless a test of that capture passed, captures again when the test fails, up to CAPTURES_PER_RUN times, and
exits non-zero unless one passed. A deployment runs it before a new node image migrates the chain, so the copy the older
node opens is proven before anything changes.

Send puts DEST in the bucket under its own name, encrypted to the owner's public key (offsite.py), and is safe to run
again: only what the bucket lacks is sent. Fetch is its way back, on the machine whose keyring holds the private key,
never the box: it writes the backup NAME to DEST and checks it, ready for restore-test. Hourly keeps the shard in ROOT
as `hourly-YYYYMMDDTHH` and sends it. The first copy of a UTC day that passes is also that day's, `nightly-YYYYMMDD`:
the same files under a second name, sent once more under that name because the bucket keeps it longer. ROOT holds the
newest KEEP_HOURLY and KEEP_DAILY of them, and an older one goes only after a new one passed. Run again the same hour,
it finishes what is missing. An hour no capture passes sends nothing, removes no copy that passed, and fails.

A final copy, the one a production teardown removes the shard after, is taken at a write boundary. The shard's RPC
proxy is its one write path (the node publishes no port) and also the path the value relay reads receipts through.
Quiesce makes it refuse every write while it keeps answering reads (public-rpc.ts WRITES_CLOSED_FILE, in its public
configuration), so outstanding withdrawals are still found and paid; reopen lifts it. A proxy older than that switch
is refused: redeploy the shard before its final copy. Verify then asks: the copy's checksums hold, its restore test passed, it is of the running chain (the node still has
the captured head), the stack's RPC refuses a write now, and no block after the captured head holds a transaction.
Blocks keep coming (the node seals empty ones), but none of them changed the game.

Compare holds a copy in service beside the shard (deploy/athanor/scripts/final_copy.py) to it, row by row, once both are
closed to writes; it exits non-zero on any difference.

Restore puts a copy whose restore test passed back where the shard's services read it: DATA_DIR, the database's volume
and the chain's volume, the chain last. It refuses while the chain that stands there still makes blocks, asked of its
own node and, when that one is down, of a scratch node on the same files. What it replaces is renamed beside the new
files, never deleted. Stopped anywhere, it is run again from the start. restore.py runs it, then deploys.
"""
from collections import Counter
from contextlib import contextmanager
import hashlib
import json
import os
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

# Run as root inside a deploy checkout that an unprivileged deploy later removes: bytecode written here would be root's.
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import offsite
from stack_lock import LOCK, isolated_stack_lock, release_abandoned

POSTGRES_USER = "herald"
DATABASE = "herald"
# Blocks read per RPC batch when counting what the node accepted after a capture.
BLOCKS_PER_BATCH = 100
KEEP_HOURLY = 12
KEEP_DAILY = 1
CAPTURES_PER_RUN = 3
RESTORE_TEST_MEMORY = "16g"
TEST_NODE_LIMITS = ("--memory", RESTORE_TEST_MEMORY, "--memory-swap", RESTORE_TEST_MEMORY)
# One line per user table, `schema.table|rows`, exact rather than estimated.
COUNTS_SQL = """SELECT format('SELECT %L || ''|'' || count(*) FROM %I.%I;', schemaname || '.' || relname, schemaname,
relname) FROM pg_stat_user_tables ORDER BY schemaname, relname
\\gexec
"""


def capture(project, data, dest):
    dest.mkdir(mode=0o700, parents=True)
    record = {"project": project, "started": utc_now(), "images": service_images(project)}
    record["postgres"] = capture_postgres(project, dest)
    record["chain"] = capture_chain(project, dest)
    record["files"] = capture_files(project, data, dest)
    write_checksums(dest)
    record["finished"] = utc_now()
    write_json(dest / "capture.json", record)
    return record


def restore_test(project, dest):
    record = json.loads((dest / "capture.json").read_text())
    verify_checksums(dest)
    scratch = dest / "restore-test"
    shutil.rmtree(scratch, ignore_errors=True)
    scratch.mkdir(mode=0o700)
    result = {"project": project, "capture": record["started"]}
    result["chain"] = restore_chain(project, record, dest, scratch)
    result["postgres"] = restore_postgres(record, dest, scratch)
    result["passed"] = result["chain"]["matches"] and result["postgres"]["complete"]
    write_json(scratch / "result.json", result)
    return result


def send(dest, bucket_file, public_key):
    verify_checksums(dest)
    bucket = offsite.read_bucket(bucket_file)
    fingerprint = offsite.recipient_fingerprint(public_key)
    sent = {name: offsite.send_file(bucket, public_key, fingerprint, f"{dest.name}/{name}", dest / name)
            for name in [*read_checksums(dest), "capture.json", "SHA256SUMS"]}
    return {"backup": dest.name, "recipient": fingerprint, "pieces_sent": sent}


def fetch(name, bucket_file, dest):
    bucket = offsite.read_bucket(bucket_file)
    dest.mkdir(mode=0o700, parents=True, exist_ok=True)
    for file in ("SHA256SUMS", "capture.json"):
        offsite.fetch_file(bucket, f"{name}/{file}", dest / file)
    for file, digest in read_checksums(dest).items():
        if not (dest / file).exists() or sha256(dest / file) != digest:
            offsite.fetch_file(bucket, f"{name}/{file}", dest / file)
    verify_checksums(dest)
    return {"backup": name, "fetched": str(dest)}


def keep(project, data, dest):
    """A freeze between two of the node's writes can leave a copy its node refuses, so one that fails its test is
    captured again."""
    for _ in range(CAPTURES_PER_RUN):
        capture_once(project, data, dest)
        result = tested(dest) or restore_test(project, dest)
        if result["passed"]:
            return result
        print(f"{dest.name}: its restore test failed: {json.dumps(result)}", file=sys.stderr, flush=True)
        (dest / "capture.json").unlink()
    return result


def tested(dest):
    result = dest / "restore-test" / "result.json"
    return json.loads(result.read_text()) if result.exists() else None


def hourly(project, data, root, bucket_file, public_key):
    now = time.gmtime()
    dest, daily = root / time.strftime("hourly-%Y%m%dT%H", now), root / time.strftime("nightly-%Y%m%d", now)
    with box_lock("hourly", project):
        remove_failed_hours(root, dest)
        if not keep(project, data, dest)["passed"]:
            raise RuntimeError(f"{dest.name}: none of {CAPTURES_PER_RUN} captures passed its restore test; nothing was sent")
        if not passed(daily):
            name_again(dest, daily)
        keep_newest(root, "hourly-*", KEEP_HOURLY)
        keep_newest(root, "nightly-*", KEEP_DAILY)
    return [send(dest, bucket_file, public_key), *send_daily(daily, bucket_file, public_key)]


def send_daily(daily, bucket_file, public_key):
    receipt = daily / "sent.json"
    if receipt.exists():
        return []
    sent = send(daily, bucket_file, public_key)
    write_json(receipt, sent)
    return [sent]


def capture_once(project, data, dest):
    if not captured(dest):
        shutil.rmtree(dest, ignore_errors=True)
        capture(project, data, dest)


def box_lock(command, project):
    """The box lock for one command of this file, which takes back the lock its own killed run left behind."""
    holder = f"backup {command} {project}"
    release_abandoned(holder, LOCK)
    return isolated_stack_lock(holder, LOCK)


def captured(dest):
    return (dest / "capture.json").exists()


def passed(dest):
    return captured(dest) and (tested(dest) or {}).get("passed") is True


def name_again(copy, name):
    """Gives a copy's files a second name, which takes no disk and outlives the first."""
    linked = copy.with_name(f".{name.name}")
    for left in (linked, name):
        shutil.rmtree(left, ignore_errors=True)
    shutil.copytree(copy, linked, copy_function=os.link)
    linked.rename(name)


def remove_failed_hours(root, current):
    """Hours that failed one after another would fill the disk. The last one stays until the next run, to be read."""
    for copy in root.glob("hourly-*"):
        if copy != current and not passed(copy):
            shutil.rmtree(copy)


def keep_newest(root, names, count):
    copies = sorted(root.glob(names))
    kept = [copy for copy in copies if passed(copy)][-count:]
    for copy in copies:
        if copy not in kept:
            shutil.rmtree(copy)


# Capture


# read-rpc.ts: the file the proxy looks for in its /config volume, and the refusal it then answers every write with.
WRITES_CLOSED_FILE = "writes-closed"
WRITES_CLOSED_MESSAGE = "Shard writes are closed for its final backup"


def quiesce(project):
    """Closes the shard's writes and keeps its reads, and is safe to run again. The proxy refuses writes itself; one
    older than that switch cannot, so the closure is lifted again and the shard must be redeployed first."""
    write_closure(project)
    if not proxy_refuses_writes(project):
        clear_closure(project)
        raise RuntimeError("The shard's proxy predates the write switch: redeploy the shard before its final backup")
    return {"project": project, "writes": "closed", "reads": "open"}


def reopen(project):
    """Lifts quiesce: the shard's proxy serves writes again, and any earlier final copy no longer verifies."""
    clear_closure(project)
    return {"project": project, "writes": "closed" if writes_closed(project) else "open"}


def writes_closed(project):
    """No write can reach the node: quiesce closed it, and the RPC the stack serves, asked now, refuses a write as
    closed. A marker alone or an unanswered question proves nothing."""
    return closure_path(project).exists() and proxy_refuses_writes(project)


def proxy_refuses_writes(project):
    """Whether the stack's RPC (the alias `rpc`, its proxy) refuses a write as closed: it is asked one, from inside the
    stack. A proxy without the switch answers otherwise, and none at all doesn't answer."""
    request = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "starknet_addInvokeTransaction", "params": [{}]})
    answer = docker(["exec", f"{project}-madara-1", "curl", "-s", "-m", "10", "-X", "POST", "-H",
                     "content-type: application/json", "-d", request, "http://rpc:8080/"], check=False).stdout
    try:
        return json.loads(answer).get("error", {}).get("message") == WRITES_CLOSED_MESSAGE
    except (json.JSONDecodeError, AttributeError):
        return False


def closure_path(project):
    return volume_path(f"{project}_public-config") / WRITES_CLOSED_FILE


def write_closure(project):
    closure_path(project).write_text("closed\n")


def clear_closure(project):
    closure_path(project).unlink(missing_ok=True)


def transactions_after(container, number):
    """How many transactions the node holds in the blocks after `number`, up to its head."""
    head = node_rpc(container, "starknet_blockNumber", [])
    count = 0
    for start in range(number + 1, head + 1, BLOCKS_PER_BATCH):
        batch = [{"jsonrpc": "2.0", "id": block, "method": "starknet_getBlockTransactionCount",
                  "params": [{"block_number": block}]} for block in range(start, min(start + BLOCKS_PER_BATCH, head + 1))]
        count += sum(answer["result"] for answer in node_batch(container, batch))
    return count


def verify(project, dest):
    """Every reason this copy cannot stand in for the running shard as drained; empty when it can."""
    record = json.loads((dest / "capture.json").read_text())
    result = json.loads((dest / "restore-test" / "result.json").read_text())
    problems = []
    try:
        verify_checksums(dest)
    except RuntimeError as error:
        problems.append(str(error))
    if record.get("project") != project or result.get("project") != project:
        problems.append("the copy is of another shard")
    if result.get("passed") is not True:
        problems.append("its restore test did not pass")
    head = record["chain"]["head"]
    node = f"{project}-madara-1"
    if node_block(node, {"block_number": head["block_number"]}) != head:
        problems.append("the running chain differs from the copy's head")
    if not writes_closed(project):
        problems.append("the shard's writes are not shown closed: quiesce it, drain, then capture")
    accepted = transactions_after(node, head["block_number"])
    if accepted:
        problems.append(f"{accepted} transactions were accepted after the capture: capture the drained shard again")
    return problems


def compare(project, copy, dest):
    """Every difference between a shard and a copy of it in service beside it, both closed to writes: the block DEST was
    captured at, transactions after it, every row their databases hold and every row their Heralds serve."""
    head = json.loads((dest / "capture.json").read_text())["chain"]["head"]
    problems = [problem for shard in (project, copy) for problem in moved_since(shard, head)]
    if problems:
        return {"problems": problems}
    stored, stored_differences = compare_stored_rows(project, copy)
    served, served_differences, unread = compare_served_rows(herald_address(project), herald_address(copy))
    return {"block": head, "stored_rows": stored, "served_rows": served, "not_served_whole": unread,
            "problems": stored_differences + served_differences}


def moved_since(project, head):
    node = f"{project}-madara-1"
    if not writes_closed(project):
        return [f"{project}: its writes are not closed"]
    if node_block(node, {"block_number": head["block_number"]}) != head:
        return [f"{project}: another block than the copy's head"]
    accepted = transactions_after(node, head["block_number"])
    return [f"{project}: {accepted} transactions after the copy's head"] if accepted else []


PROGRESS_TABLES = ("public.herald_history_progress",)


def compare_stored_rows(project, copy):
    containers = [f"{shard}-postgres-1" for shard in (project, copy)]
    tables = [set(parse_counts(table_counts(container, POSTGRES_USER))) for container in containers]
    problems = [f"{table}: only one of the two has it" for table in sorted(tables[0] ^ tables[1])]
    rows = 0
    with tempfile.TemporaryDirectory(prefix="shard-compare-") as scratch:
        digests = [Path(scratch) / name for name in ("original", "copy")]
        for table in sorted((tables[0] & tables[1]) - set(PROGRESS_TABLES)):
            for container, path in zip(containers, digests):
                write_row_digests(container, table, path)
            rows += count_lines(["cat", digests[0]])
            problems += row_differences(table, count_lines(["comm", "-23", *digests]), count_lines(["comm", "-13", *digests]))
    return rows, problems


def write_row_digests(container, table, path):
    query = row_digests_query(table)
    docker_to_file(["exec", container, "psql", "-U", POSTGRES_USER, "-d", DATABASE, "-At", "-c", query], path)


def row_digests_query(table):
    row = "(to_jsonb(held) - 'updated_at')" if table == "public.herald_fold_checkpoints" else "held"
    return f'SELECT md5({row}::text) COLLATE "C" FROM {table} AS held ORDER BY 1'


def count_lines(command):
    with subprocess.Popen(command, stdout=subprocess.PIPE, env={**os.environ, "LC_ALL": "C"}) as listing:
        lines = sum(1 for _ in listing.stdout)
    if listing.returncode:
        raise subprocess.CalledProcessError(listing.returncode, command)
    return lines


def row_differences(name, missing, extra):
    return [f"{name}: {missing} rows missing in the copy, {extra} only there"] if missing or extra else []


def herald_address(project):
    return "http://" + docker_output(["port", f"{project}-herald-port-1", "3003"]).splitlines()[0]


def compare_served_rows(original, copy):
    games = [served_games(herald) for herald in (original, copy)]
    if games[0] != games[1]:
        return 0, ["the two Heralds list other games"], []
    rows, problems, unread = 0, [], []
    for game in games[0]:
        held, whole = served_rows(original, game)
        copied, _ = served_rows(copy, game)
        rows += held.total()
        problems += row_differences(f"game {game} as served", (held - copied).total(), (copied - held).total())
        unread += [f"game {game} {model}" for model in whole]
    return rows, problems, unread


def served_games(herald):
    return sorted(game["game_id"] for game in herald_json(herald, "/games")["games"])


def served_rows(herald, game):
    """A game's rows by model, and the models too large for one answer. A finished game is served whole, as its review."""
    rows, unread = Counter(), []
    for model in served_models(herald):
        try:
            rows += model_rows(herald_json(herald, f"/games/{game}/snapshot?models={model}"))
        except HTTPError as error:
            error.close()
            if error.code == 409:
                return model_rows(herald_json(herald, f"/games/{game}/review/snapshot")), []
            if error.code not in (400, 413):
                raise
            unread.append(model)
    return rows, unread


def served_models(herald):
    schemas = {release["schema"] for release in herald_json(herald, "/manifest")["releases"].values()}
    return sorted({model["name"] for schema in schemas for model in herald_json(herald, f"/schemas/{schema}")["models"]})


def model_rows(snapshot):
    return Counter(f'{part["model"]} {json.dumps(row, sort_keys=True)}' for part in snapshot["models"] for row in part["rows"])


def herald_json(herald, path):
    with urlopen(Request(herald + path, headers={"User-Agent": "shard-backup"}), timeout=60) as response:
        return json.load(response)


def capture_postgres(project, dest):
    container = f"{project}-postgres-1"
    started = time.monotonic()
    docker_to_archive(["exec", container, "pg_basebackup", "-U", POSTGRES_USER, "-D", "-", "-Ft", "-X", "fetch", "-c",
                       "fast", "--manifest-checksums=SHA256"], dest / "base.tar.zst")
    docker_to_file(["exec", container, "pg_dumpall", "-U", POSTGRES_USER, "--globals-only"], dest / "globals.sql")
    docker_to_file(["exec", container, "pg_dump", "-U", POSTGRES_USER, "-Fc", "-Z", "6", DATABASE], dest / "herald.dump")
    (dest / "counts-live.txt").write_text(table_counts(container, POSTGRES_USER))
    return {"seconds": round(time.monotonic() - started, 1)}


def capture_chain(project, dest):
    node = f"{project}-madara-1"
    volume = volume_path(f"{project}_chain")
    links = volume.parent / "backup-links"
    shutil.rmtree(links, ignore_errors=True)
    head = node_block(node, "latest")
    try:
        frozen = time.monotonic()
        docker(["pause", node])
        try:
            lengths = link_files(volume, links)
        finally:
            docker(["unpause", node])
        frozen_seconds = round(time.monotonic() - frozen, 3)
        cut_to_length(lengths)
        archive(links, dest / "chain.tar.zst")
    finally:
        shutil.rmtree(links, ignore_errors=True)
    return {"head": head, "frozen_seconds": frozen_seconds, "bytes": (dest / "chain.tar.zst").stat().st_size,
            "args": container_args(node)}


def link_files(source, links):
    """Hard-links every file under `source` into `links` and returns the length of each that the node may still
    append to: all but RocksDB's table files, which are complete once written."""
    lengths = {}
    for directory, _, names in os.walk(source):
        target = links / Path(directory).relative_to(source)
        target.mkdir(mode=0o700)
        keep_access(Path(directory), target)
        for name in names:
            os.link(Path(directory) / name, target / name)
            if not name.endswith(".sst"):
                lengths[target / name] = (target / name).stat().st_size
    return lengths


def keep_access(source, target):
    """Gives `target` the owner and mode of `source`: the deploy reads the node's compiled classes without being root."""
    access = source.stat()
    os.chown(target, access.st_uid, access.st_gid)
    target.chmod(stat.S_IMODE(access.st_mode))


def cut_to_length(lengths):
    """Replaces each link by its own copy of the bytes it had at the freeze."""
    for path, length in lengths.items():
        shared = path.rename(path.with_name(f"{path.name}.shared"))
        shutil.copy2(shared, path)
        os.truncate(path, length)
        shared.unlink()


def capture_files(project, data, dest):
    archive(data, dest / "data.tar.zst")
    return {"data": str(data)}


def service_images(project):
    """Each service's image under the name it was started from: `docker ps` cuts it to an id only this machine knows."""
    containers = docker_output(["ps", "-aq", "--filter", f"label=com.docker.compose.project={project}"]).split()
    if not containers:
        return {}
    named = docker_output(["inspect", "--format", '{{index .Config.Labels "com.docker.compose.service"}} {{.Config.Image}}',
                           *containers])
    return dict(line.split(" ", 1) for line in named.splitlines() if line)


# Restore test


@contextmanager
def scratch_container(name):
    """Keeps `name` for one scratch container: the one a killed run left goes first, this run's at the end, each with the
    unnamed volume its image made for the copied database."""
    docker(["rm", "-f", "-v", name], check=False)
    try:
        yield
    finally:
        docker(["rm", "-f", "-v", name], check=False)


def start_scratch_node(name, image, args, files, config, limits=()):
    docker(["run", "-d", "--name", name, "--network", "none", *limits, "-v", f"{files}:/data",
            "-v", f"{config}:/config/chain-config.yaml:ro", image, *restored_node_args(args)])


def restore_chain(project, record, dest, scratch):
    name = f"restore-{project}-chain"
    head = record["chain"]["head"]
    try:
        with scratch_container(name):
            docker(["volume", "rm", name], check=False)
            docker(["volume", "create", name])
            extract(dest / "chain.tar.zst", volume_path(name))
            extract(dest / "data.tar.zst", scratch / "data")
            captured_config = scratch / "data" / "chain-config.yaml"
            start_scratch_node(name, record["images"]["madara"], record["chain"]["args"], name, captured_config,
                               TEST_NODE_LIMITS)
            restored = node_block(name, {"block_number": head["block_number"]}) if comes_up(name) else None
    finally:
        docker(["volume", "rm", name], check=False)
        shutil.rmtree(scratch / "data", ignore_errors=True)
    return {"restored": restored, "captured": head, "matches": restored == head}


def restore_postgres(record, dest, scratch):
    image = record["images"]["postgres"]
    live = parse_counts((dest / "counts-live.txt").read_text())
    base = restore_base_backup(image, dest, scratch)
    dump = restore_dump(image, dest)
    (scratch / "counts-base.txt").write_text(base["counts"])
    (scratch / "counts-dump.txt").write_text(dump["counts"])
    missing = {"base": missing_tables(live, parse_counts(base["counts"])),
               "dump": missing_tables(live, parse_counts(dump["counts"]))}
    return {"verified": base["verified"], "missing_tables": missing,
            "rows": {"live": sum(live.values()), "base": sum(parse_counts(base["counts"]).values()),
                     "dump": sum(parse_counts(dump["counts"]).values())},
            "complete": base["verified"] and not missing["base"] and not missing["dump"]}


def extract_database(image, dest, directory):
    """The base backup, compressed or, in a copy older than that, plain: tar reads which it is from the file."""
    uid = docker_output(["run", "--rm", "--network", "none", image, "id", "-u", "postgres"])
    base = next(dest.glob("base.tar*"))
    directory.mkdir(mode=0o700)
    subprocess.run(["tar", "-C", str(directory), "-xf", str(base)], check=True)
    subprocess.run(["chown", "-R", f"{uid}:{uid}", str(directory)], check=True)
    return uid


def restore_base_backup(image, dest, scratch):
    name, directory = "restore-postgres-base", scratch / "pgbase"
    try:
        uid = extract_database(image, dest, directory)
        verified = docker(["run", "--rm", "--network", "none", "-u", uid, "-v", f"{directory}:/pg", image,
                           "pg_verifybackup", "/pg"], check=False).returncode == 0
        with scratch_container(name):
            docker(["run", "-d", "--name", name, "--network", "none", "-u", uid,
                    "-v", f"{directory}:/var/lib/postgresql/data", image])
            wait_for_postgres(name, POSTGRES_USER)
            return {"verified": verified, "counts": table_counts(name, POSTGRES_USER)}
    finally:
        shutil.rmtree(directory, ignore_errors=True)


def restore_dump(image, dest):
    name = "restore-postgres-dump"
    with scratch_container(name):
        docker(["run", "-d", "--name", name, "--network", "none", "-e", "POSTGRES_USER=scratch",
                "-e", "POSTGRES_PASSWORD=scratch", image])
        wait_for_postgres(name, "scratch")
        docker_from_file(["exec", "-i", name, "psql", "-U", "scratch", "-d", "postgres", "-q"], dest / "globals.sql")
        docker(["exec", name, "createdb", "-U", "scratch", "-O", POSTGRES_USER, DATABASE])
        docker_from_file(["exec", "-i", name, "pg_restore", "-U", "scratch", "-d", DATABASE, "--exit-on-error"],
                         dest / "herald.dump")
        return {"counts": table_counts(name, "scratch")}


# The node's own flags, minus the collector it cannot reach from a scratch container without a network.
def restored_node_args(args):
    return [arg for arg in args if not arg.startswith("--otel-")]


def parse_counts(text):
    return {table: int(rows) for table, rows in (line.rsplit("|", 1) for line in text.splitlines() if line)}


def missing_tables(live, restored):
    return sorted(set(live) - set(restored))


class RestoreRefused(RuntimeError):
    pass


def restore(project, chain, data, dest):
    record = proven_copy(dest)
    with staged_files() as stage:
        stage_data(stage, chain, data, dest)
        database, chain_files = volume_files(project, "postgres"), volume_files(project, "chain")
        refuse_a_working_chain(project, chain_files, data, record)
        stage(database, lambda staged: extract_database(record["images"]["postgres"], dest, staged))
        open_compiled_classes(stage(chain_files, lambda staged: extract(dest / "chain.tar.zst", staged)))
        remove_containers(project)
        volume_files(project, "public-config")
        clear_closure(project)
        set_aside = [put_in_place(path) for path in (data, database, chain_files)]
    return {"project": project, "restored": record["chain"]["head"], "captured": record["started"],
            "set_aside": [str(path) for path in set_aside if path]}


def proven_copy(dest):
    """The copy's record, once its files are whole and its own restore test passed."""
    verify_checksums(dest)
    record = json.loads((dest / "capture.json").read_text())
    tested = dest / "restore-test" / "result.json"
    result = json.loads(tested.read_text()) if tested.exists() else {}
    if result.get("passed") is not True or result.get("capture") != record["started"]:
        raise RestoreRefused("no restore test of this copy passed: run restore-test on it first")
    return record


def volume_files(project, name):
    """The files of one of the shard's volumes, made as Compose would when the box has none."""
    volume = f"{project}_{name}"
    docker(["volume", "create", "--label", f"com.docker.compose.project={project}",
            "--label", f"com.docker.compose.volume={name}", volume])
    return volume_path(volume)


def staged_beside(path):
    return path.with_name(f"{path.name}.restoring")


@contextmanager
def staged_files():
    """Fills the copy's files beside the ones they replace, so a full disk or a bad archive replaces nothing. Files not
    in place at the end are removed: a refused restore leaves no private key, and nothing a deploy takes for a chain."""
    filled = []

    def stage(path, fill):
        staged = staged_beside(path)
        filled.append(staged)
        shutil.rmtree(staged, ignore_errors=True)
        fill(staged)
        return staged

    try:
        yield stage
    finally:
        for staged in filled:
            shutil.rmtree(staged, ignore_errors=True)


def open_compiled_classes(chain_files):
    """Lets the deploy, which is not root, read the node's compiled classes: the first copies this file made closed every
    directory to all but root."""
    for directory in (chain_files, chain_files / "native_classes"):
        if directory.is_dir():
            directory.chmod(0o755)


def stage_data(stage, chain, data, dest):
    staged = stage(data, lambda directory: extract(dest / "data.tar.zst", directory))
    recorded = json.loads((staged / "native-world.json").read_text())["shard"]["chainId"]
    if int(recorded, 16) != int.from_bytes(chain.encode("ascii")):
        raise RestoreRefused(f"the copy is of chain {recorded}, not {chain}")
    operator = data.parent.stat()
    for path in (staged, *staged.rglob("*")):
        os.chown(path, operator.st_uid, operator.st_gid, follow_symlinks=False)


def refuse_a_working_chain(project, files, data, record):
    """A chain that makes blocks under its own node or a scratch one is kept. Only files no node can run are replaced."""
    if not holds_files(files):
        return
    volume, refusal = f"{project}_chain", "the chain on this box still makes blocks, so it is kept"
    serving = containers_on(volume)
    if any(makes_blocks(container) for container in serving):
        raise RestoreRefused(refusal)
    images = service_images(project)
    args = container_args(f"{project}-madara-1") if "madara" in images else record["chain"]["args"]
    image = images.get("madara", record["images"]["madara"])
    config = next(path for path in (data / "chain-config.yaml", staged_beside(data) / "chain-config.yaml") if path.exists())
    for container in serving:
        docker(["stop", container])
    if containers_on(volume):
        raise RuntimeError(f"a container still runs on {volume}; nothing was replaced")
    if scratch_node_makes_blocks(f"restore-{project}-standing", image, args, files, config):
        for container in serving:
            docker(["start", container])
        raise RestoreRefused(f"{refusal}. Its services are what is down: deploy again instead")


def scratch_node_makes_blocks(name, image, args, files, config):
    with scratch_container(name):
        start_scratch_node(name, image, args, files, config)
        return comes_up(name)


def comes_up(container):
    """Answering is not enough: a node that refuses its files serves RPC for a moment before it exits."""
    try:
        wait_for_node(container)
        return makes_blocks(container)
    except NodeSilent:
        return False


def makes_blocks(container, questions=60):
    """Whether the node's head grows over `questions` seconds or more. An unanswered question is asked again: a good
    node is slow on a busy machine."""
    heads = set()
    for _ in range(questions):
        try:
            heads.add(node_rpc(container, "starknet_blockNumber", []))
        except (subprocess.CalledProcessError, json.JSONDecodeError, KeyError):
            pass
        if len(heads) > 1:
            return True
        time.sleep(1)
    return False


def containers_on(volume):
    return docker_output(["ps", "--quiet", "--filter", f"volume={volume}"]).split()


def remove_containers(project):
    containers = docker_output(["ps", "--all", "--quiet", "--filter", f"label=com.docker.compose.project={project}"]).split()
    if containers:
        docker(["rm", "-f", *containers])


def holds_files(path):
    return path.exists() and any(path.iterdir())


def put_in_place(path):
    """Moves the staged files to `path`; what stood there keeps its place beside them, under the name returned."""
    set_aside = None
    if holds_files(path):
        set_aside = path.with_name(f"{path.name}.set-aside-{time.time_ns()}")
        path.rename(set_aside)
    elif path.exists():
        path.rmdir()
    staged_beside(path).rename(path)
    return set_aside


# Docker, files and the node's RPC


class NodeSilent(RuntimeError):
    pass


def docker(arguments, check=True):
    return subprocess.run(["docker", *arguments], check=check, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)


def docker_output(arguments):
    return docker(arguments).stdout.strip()


def docker_to_file(arguments, path):
    with open(path, "wb") as output:
        subprocess.run(["docker", *arguments], check=True, stdout=output)


def docker_to_archive(arguments, path):
    with subprocess.Popen(["docker", *arguments], stdout=subprocess.PIPE) as source:
        subprocess.run(["zstd", "-T4", "-q", "-o", str(path)], check=True, stdin=source.stdout)
    if source.returncode != 0:
        raise subprocess.CalledProcessError(source.returncode, source.args)


def docker_from_file(arguments, path):
    with open(path, "rb") as source:
        subprocess.run(["docker", *arguments], check=True, stdin=source, stdout=subprocess.DEVNULL)


def table_counts(container, user):
    return subprocess.run(["docker", "exec", "-i", container, "psql", "-U", user, "-d", DATABASE, "-At", "-q"],
                          input=COUNTS_SQL, check=True, stdout=subprocess.PIPE, text=True).stdout


# The node's own flags: its command, without the image entrypoint that `.Args` would repeat.
def container_args(container):
    return json.loads(docker_output(["inspect", "-f", "{{json .Config.Cmd}}", container]))


def volume_path(volume):
    return Path(docker_output(["volume", "inspect", "-f", "{{.Mountpoint}}", volume]))


def archive(source, target):
    """tar exits 1, the archive complete, when a file it read was touched meanwhile: a running node does that to a
    table file it finishes or drops, and the metrics collector to its logs in the data directory."""
    packed = subprocess.run(["tar", "-C", str(source), "-I", "zstd -T4", "-cf", str(target), "."])
    if packed.returncode not in (0, 1):
        packed.check_returncode()


def extract(source, target):
    target.mkdir(mode=0o700, parents=True, exist_ok=True)
    subprocess.run(["tar", "-C", str(target), "-I", "zstd -T4", "-xf", str(source)], check=True)


def node_rpc(container, method, params):
    request = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
    response = docker_output(["exec", container, "curl", "-s", "-m", "5", "-X", "POST", "-H",
                              "content-type: application/json", "-d", request, "http://127.0.0.1:9944"])
    return json.loads(response)["result"]


def node_batch(container, requests):
    response = docker_output(["exec", container, "curl", "-s", "-m", "30", "-X", "POST", "-H",
                              "content-type: application/json", "-d", json.dumps(requests), "http://127.0.0.1:9944"])
    answers = json.loads(response)
    if not isinstance(answers, list) or len(answers) != len(requests) or any("result" not in answer for answer in answers):
        raise RuntimeError("The node did not answer every block in its batch")
    return answers


def node_block(container, block):
    result = node_rpc(container, "starknet_getBlockWithTxHashes", [block])
    return {key: result[key] for key in ("block_number", "block_hash", "new_root")}


def wait_for_node(container, attempts=90):
    for _ in range(attempts):
        try:
            node_rpc(container, "starknet_blockNumber", [])
            return
        except (subprocess.CalledProcessError, json.JSONDecodeError, KeyError):
            time.sleep(2)
    raise NodeSilent(f"{container} did not answer RPC")


# Over TCP: a fresh image's entrypoint first runs a socket-only server for initialization, then restarts it.
def wait_for_postgres(container, user, attempts=60):
    for _ in range(attempts):
        if docker(["exec", container, "pg_isready", "-h", "127.0.0.1", "-U", user, "-q"], check=False).returncode == 0:
            return
        time.sleep(1)
    raise RuntimeError(f"{container} did not accept connections")


def write_checksums(dest):
    lines = [f"{sha256(path)}  {path.name}" for path in sorted(dest.iterdir()) if path.is_file()]
    (dest / "SHA256SUMS").write_text("\n".join(lines) + "\n")


def read_checksums(dest):
    lines = (dest / "SHA256SUMS").read_text().splitlines()
    return {name: digest for digest, name in (line.split("  ", 1) for line in lines)}


def verify_checksums(dest):
    for name, digest in read_checksums(dest).items():
        if sha256(dest / name) != digest:
            raise RuntimeError(f"{name} does not match its checksum")


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as source:
        for block in iter(lambda: source.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2) + "\n")


def utc_now():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def stop_on_signal(number, _frame):
    """A stopped command unwinds: capture starts the node again and the box lock is released."""
    sys.exit(128 + number)


def main(argv):
    if argv[:1] != ["fetch"] and os.geteuid() != 0:
        raise SystemExit("Run as root: capture reads Docker volumes directly")
    os.umask(0o077)
    signal.signal(signal.SIGTERM, stop_on_signal)
    if argv[:1] == ["capture"] and len(argv) == 4:
        with box_lock("capture", argv[1]):
            record = capture(argv[1], Path(argv[2]).resolve(), Path(argv[3]).resolve())
        print(json.dumps(record, indent=2))
    elif argv[:1] == ["keep"] and len(argv) == 4:
        with box_lock("keep", argv[1]):
            result = keep(argv[1], Path(argv[2]).resolve(), Path(argv[3]).resolve())
        print(json.dumps(result, indent=2))
        sys.exit(0 if result["passed"] else 1)
    elif argv[:1] == ["restore-test"] and len(argv) == 3:
        with box_lock("restore-test", argv[1]):
            result = restore_test(argv[1], Path(argv[2]).resolve())
        print(json.dumps(result, indent=2))
        sys.exit(0 if result["passed"] else 1)
    elif argv[:1] == ["quiesce"] and len(argv) == 2:
        try:
            print(json.dumps(quiesce(argv[1])))
        except (RuntimeError, subprocess.CalledProcessError) as error:
            print(json.dumps({"project": argv[1], "problem": str(error)}))
            sys.exit(1)
    elif argv[:1] == ["reopen"] and len(argv) == 2:
        try:
            print(json.dumps(reopen(argv[1])))
        except (RuntimeError, subprocess.CalledProcessError) as error:
            print(json.dumps({"project": argv[1], "problem": str(error)}))
            sys.exit(1)
    elif argv[:1] == ["verify"] and len(argv) == 3:
        problems = verify(argv[1], Path(argv[2]).resolve())
        print(json.dumps({"verified": not problems, "problems": problems}))
        sys.exit(0 if not problems else 1)
    elif argv[:1] == ["restore"] and len(argv) == 5:
        try:
            with box_lock("restore", argv[1]):
                print(json.dumps(restore(argv[1], argv[2], Path(argv[3]).resolve(), Path(argv[4]).resolve())))
        except RestoreRefused as error:
            print(json.dumps({"project": argv[1], "problem": str(error)}))
            sys.exit(1)
    elif argv[:1] == ["compare"] and len(argv) == 4:
        result = compare(argv[1], argv[2], Path(argv[3]).resolve())
        print(json.dumps(result))
        sys.exit(1 if result["problems"] else 0)
    elif argv[:1] == ["send"] and len(argv) == 4:
        print(json.dumps(send(*(Path(path).resolve() for path in argv[1:])), indent=2))
    elif argv[:1] == ["hourly"] and len(argv) == 6:
        print(json.dumps(hourly(argv[1], *(Path(path).resolve() for path in argv[2:])), indent=2))
    elif argv[:1] == ["fetch"] and len(argv) == 4:
        print(json.dumps(fetch(argv[1], Path(argv[2]).resolve(), Path(argv[3]).resolve()), indent=2))
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])

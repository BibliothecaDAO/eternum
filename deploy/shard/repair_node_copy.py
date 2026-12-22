"""Repair the chain of a stopped node that no longer starts, on a copy, then put the proven copy in its place.

    sudo python3 repair_node_copy.py prove PROJECT DATA_DIR LIB
    sudo python3 repair_node_copy.py place PROJECT

Try it before restoring an older backup: a restore loses every block made since that backup, this loses none that was
confirmed. PROJECT and DATA_DIR are those of backup.py. LIB is a directory holding rocksdict 0.3.23, whose RocksDB is
the node's: `python3 -m pip install --target LIB rocksdict==0.3.23`, on any machine with the box's Python.

Two faults keep a node from starting. Its `preconfirmed` table can hold so many deletes that reading them takes more
memory than the box has. And a node killed between writing a block's state and publishing the block must undo that
block, which it refuses once its last checkpoint is older than the history it keeps. Prove copies the chain's volume,
empties that table and marks the last confirmed block as the checkpoint. The node then undoes the unpublished block
itself.

Prove only reads the volume. The copy is proven when the node, on it and without a network, finds the state root of
the last confirmed block, serves that block as the volume's own files hold it, and makes a new block after each of
three hard kills. Run again, it starts from a new copy. Place refuses a copy that was not proven, or a volume that
changed since. It renames the volume's files beside the copy it puts there and deletes nothing. The node is then
started as usual.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import backup

HARD_KILLS = 3
COPY_MEMORY, EDIT_MEMORY = "2G", "12G"
SECONDS_TO_A_BLOCK = 60


class RepairRefused(RuntimeError):
    pass


def prove(project, data, lib):
    files = stopped_chain(project)
    copy, record = backup.staged_beside(files), proof_of(files)
    record.unlink(missing_ok=True)
    shutil.rmtree(copy, ignore_errors=True)
    before = listing(files)
    limited(COPY_MEMORY, ["cp", "-a", str(files), str(copy)])
    if listing(copy) != before:
        raise RepairRefused("the copy differs from the volume")
    tool = [sys.executable, "-I", str(Path(__file__).resolve())]
    last = json.loads(limited(EDIT_MEMORY, [*tool, "edit", str(copy), lib]))
    proof = prove_with_the_node(project, copy, data / "chain-config.yaml", last)
    if listing(files) != before:
        raise RepairRefused("the volume changed meanwhile")
    backup.write_json(record, {**proof, "volume": before})
    return proof


def place(project):
    files = stopped_chain(project)
    copy, record = backup.staged_beside(files), proof_of(files)
    if not record.exists() or not copy.exists():
        raise RepairRefused("no proven copy waits: run prove first")
    if files.exists() and listing(files) != json.loads(record.read_text())["volume"]:
        raise RepairRefused("the volume changed since the copy was proven: run prove again")
    set_aside = backup.put_in_place(files)
    record.unlink()
    return {"project": project, "set_aside": str(set_aside) if set_aside else None}


def stopped_chain(project):
    if backup.containers_on(f"{project}_chain"):
        raise RepairRefused(f"a container still runs on {project}_chain: stop the node first")
    return backup.volume_path(f"{project}_chain")


def proof_of(files):
    return files.with_name(f"{files.name}.repaired.json")


def listing(root):
    return sorted([str(path.relative_to(root)), path.stat().st_size, path.stat().st_mtime_ns]
                  for path in root.rglob("*") if path.is_file())


def limited(memory, command):
    """Runs `command` where it cannot take the memory of what the box serves."""
    return subprocess.run(["systemd-run", "--quiet", "--wait", "--pipe", "--collect", "-p", f"MemoryMax={memory}", "-p",
                           "MemorySwapMax=0", *command], check=True, stdout=subprocess.PIPE, text=True).stdout


def edit(copy, lib):
    """Replays the logs without flushing, empties the preconfirmed table and marks the last confirmed block."""
    sys.path.insert(0, lib)
    from rocksdict import Options, Rdict
    database = Path(copy) / "db"
    settings = database / "rocksdict-config.json"
    hold_flushes(max(database.glob("OPTIONS-*")))
    settings.write_text(json.dumps({"raw_mode": True, "prefix_extractors": {}}))
    options, columns = Options.load_latest(str(database))
    data = Rdict(str(database), options, columns)
    meta = data.get_column_family("meta")
    confirmed = confirmed_block(meta.get(b"HEAD_PROJECTION"))
    header = data.get_column_family("block_info").get(confirmed.to_bytes(4, "big"))
    data.drop_column_family("preconfirmed")
    data.create_column_family("preconfirmed", columns["preconfirmed"])
    meta[b"PARALLEL_MERKLE_CHECKPOINT/" + confirmed.to_bytes(8, "big")] = b"\x01"
    meta[b"PARALLEL_MERKLE_LATEST_CHECKPOINT"] = encode(confirmed)
    data.close()
    settings.unlink()
    print(json.dumps({"confirmed": confirmed, "header": header.hex()}))


def hold_flushes(options_file):
    text = options_file.read_text()
    text, recovery = re.subn(r"avoid_flush_during_recovery=\w+", "avoid_flush_during_recovery=true", text)
    text, buffers = re.subn(r"(?m)^(\s*)write_buffer_size=\d+", rf"\g<1>write_buffer_size={4 << 30}", text)
    if recovery != 1 or not buffers:
        raise RepairRefused(f"{options_file.name} is not laid out as this tool knows it")
    options_file.write_text(text)


def confirmed_block(head):
    """The node's head is a confirmed block (0) or the block being made on top of it (1), then its number."""
    number = decode(head[1:])
    return number - 1 if head[0] == 1 else number


def decode(raw):
    """A bincode integer: one byte up to 250, else a marker and the number's 2, 4 or 8 bytes."""
    return raw[0] if raw[0] < 251 else int.from_bytes(raw[1:1 + {251: 2, 252: 4, 253: 8}[raw[0]]], "little")


def encode(number):
    if number < 251:
        return bytes([number])
    return b"\xfb" + number.to_bytes(2, "little") if number < 1 << 16 else b"\xfc" + number.to_bytes(4, "little")


def prove_with_the_node(project, copy, config, last):
    name, node, number = f"repair-{project}-chain", f"{project}-madara-1", last["confirmed"]
    image = backup.docker_output(["inspect", "-f", "{{.Image}}", node])
    with backup.scratch_container(name):
        backup.start_scratch_node(name, image, backup.container_args(node), copy, config, backup.TEST_NODE_LIMITS)
        reopened = [wait_for_a_block_after(name, number + 1)]
        block = backup.node_block(name, {"block_number": number})
        refuse_another_block(block, last["header"])
        refuse_an_unchecked_state(name, number)
        for _ in range(HARD_KILLS):
            head = backup.node_rpc(name, "starknet_blockNumber", [])
            backup.docker(["kill", "-s", "KILL", name])
            backup.docker(["start", name])
            reopened.append(wait_for_a_block_after(name, head))
            if backup.node_block(name, {"block_number": number}) != block:
                raise RepairRefused(f"block {number} changed after a hard kill")
        backup.docker(["stop", "-t", str(SECONDS_TO_A_BLOCK), name])
    return {"last_confirmed": block, "seconds_to_a_new_block": reopened}


def wait_for_a_block_after(name, number):
    started = time.monotonic()
    while time.monotonic() - started < SECONDS_TO_A_BLOCK:
        try:
            if backup.node_rpc(name, "starknet_blockNumber", []) > number:
                return round(time.monotonic() - started, 1)
        except (subprocess.CalledProcessError, json.JSONDecodeError, KeyError):
            pass
        time.sleep(0.2)
    raise RepairRefused(f"the node made no block after {number}: {node_log(name)[-600:]}")


def refuse_another_block(block, header):
    if not all(block[field].removeprefix("0x").zfill(64) in header for field in ("block_hash", "new_root")):
        raise RepairRefused(f"block {block['block_number']} is not the one the volume holds")


def refuse_an_unchecked_state(name, number):
    if not re.search(rf"block_number={number} expected_root=(0x\w+) actual_root=\1 match=true", node_log(name)):
        raise RepairRefused(f"the node did not confirm the state root of block {number}")


def node_log(name):
    log = backup.docker(["logs", name])
    return log.stdout + log.stderr


def main(argv):
    if os.geteuid() != 0:
        raise SystemExit("Run as root: this reads Docker volumes directly")
    if argv[:1] == ["edit"] and len(argv) == 3:
        return edit(*argv[1:])
    os.umask(0o077)
    try:
        if argv[:1] == ["prove"] and len(argv) == 4:
            with backup.box_lock("repair", argv[1]):
                result = prove(argv[1], Path(argv[2]).resolve(), str(Path(argv[3]).resolve()))
        elif argv[:1] == ["place"] and len(argv) == 2:
            with backup.box_lock("repair", argv[1]):
                result = place(argv[1])
        else:
            raise SystemExit(__doc__)
    except RepairRefused as error:
        raise SystemExit(f"Refused: {error}")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main(sys.argv[1:])

from contextlib import redirect_stdout
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "deploy/shard"))
import backup
import restore

CHAIN, PROJECT = "REALMS", "shard"


class Box:
    """The box's Docker: volumes are directories, and a node makes blocks only on files that hold a whole chain."""

    def __init__(self, root):
        self.root, self.serving, self.known, self.heads, self.calls = root, {}, set(), {}, []
        self.stops = True

    def files(self, volume):
        return self.root / "volumes" / volume / "_data"

    def docker(self, arguments, check=True):
        self.calls.append(arguments[0])
        answer = getattr(self, f"do_{arguments[0]}")(arguments[1:]) or ""
        if answer is False:
            raise subprocess.CalledProcessError(1, arguments)
        return SimpleNamespace(stdout=answer, returncode=0)

    def do_volume(self, arguments):
        path = self.files(arguments[-1])
        if arguments[0] == "create":
            path.parent.mkdir(parents=True, exist_ok=True)
            if not path.exists() and not list(path.parent.iterdir()):
                path.mkdir()
        return str(path)

    def do_ps(self, arguments):
        if "--all" in arguments or "-aq" in arguments:
            return "\n".join(self.known)
        return "\n".join(self.serving)

    def do_inspect(self, arguments):
        if "--format" in arguments:
            return "\n".join(f"{name.split('-')[1]} image" for name in arguments[2:])
        return '["--base-path=/data"]'

    def do_run(self, arguments):
        if "-d" not in arguments:
            return str(os.getuid())
        files = Path(arguments[arguments.index("-v") + 1].split(":")[0])
        self.serving[arguments[arguments.index("--name") + 1]] = files

    def do_exec(self, arguments):
        files = self.serving.get(arguments[0])
        if files is None or not (files / "whole").exists():
            raise subprocess.CalledProcessError(7, arguments)
        self.heads[arguments[0]] = self.heads.get(arguments[0], 0) + 1
        return json.dumps({"result": self.heads[arguments[0]]})

    def do_stop(self, arguments):
        if self.stops:
            self.serving.pop(arguments[0])

    def do_start(self, arguments):
        self.serving[arguments[0]] = self.files(f"{PROJECT}_chain")

    def do_rm(self, arguments):
        for name in arguments[1:]:
            self.serving.pop(name, None)
            self.known.discard(name)


class RestoreTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.box = Box(self.root)
        self.data, self.copy = self.root / "run/data", self.root / "copy"
        self.data.parent.mkdir()
        self.chain, self.database = (self.box.files(f"{PROJECT}_{name}") for name in ("chain", "postgres"))
        self.enterContext(patch.object(backup, "docker", self.box.docker))
        self.enterContext(patch.object(backup.time, "sleep"))
        self.make_copy()

    def make_copy(self, chain=CHAIN):
        source = self.root / f"source-{chain}"
        for name, files in {"data": {"native-world.json": json.dumps({"shard": {"chainId": "0x" + chain.encode().hex()}}),
                                     "chain-config.yaml": "new", "vrf-key.json": "new key"},
                            "chain": {"whole": "new chain"}, "base": {"PG_VERSION": "17"}}.items():
            (source / name).mkdir(parents=True)
            for file, text in files.items():
                (source / name / file).write_text(text)
        shutil.rmtree(self.copy, ignore_errors=True)
        self.copy.mkdir()
        backup.archive(source / "data", self.copy / "data.tar.zst")
        backup.archive(source / "chain", self.copy / "chain.tar.zst")
        backup.archive(source / "base", self.copy / "base.tar.zst")
        backup.write_checksums(self.copy)
        record = {"started": "today", "images": {"madara": "image", "postgres": "image"},
                  "chain": {"head": {"block_number": 7}, "args": ["--base-path=/data"]}}
        backup.write_json(self.copy / "capture.json", record)
        (self.copy / "restore-test").mkdir()
        self.write_verdict({"passed": True, "capture": "today"})

    def write_verdict(self, result):
        backup.write_json(self.copy / "restore-test/result.json", result)

    def standing(self, whole, served=True):
        self.box.docker(["volume", "create", f"{PROJECT}_chain"])
        self.box.docker(["volume", "create", f"{PROJECT}_postgres"])
        (self.chain / ("whole" if whole else "torn")).write_text("old chain")
        (self.database / "PG_VERSION").write_text("16")
        self.data.mkdir()
        (self.data / "vrf-key.json").write_text("old key")
        self.box.known = {f"{PROJECT}-madara-1", f"{PROJECT}-herald-1"}
        if served:
            self.box.serving[f"{PROJECT}-madara-1"] = self.chain
        self.box.calls.clear()

    def restore(self):
        return backup.restore(PROJECT, CHAIN, self.data, self.copy)

    def assert_restored(self):
        self.assertEqual((self.chain / "whole").read_text(), "new chain")
        self.assertEqual((self.database / "PG_VERSION").read_text(), "17")
        self.assertEqual((self.data / "vrf-key.json").read_text(), "new key")

    def assert_kept(self, chain_file="whole"):
        self.assertEqual((self.chain / chain_file).read_text(), "old chain")
        self.assertEqual((self.database / "PG_VERSION").read_text(), "16")
        self.assertEqual((self.data / "vrf-key.json").read_text(), "old key")

    def test_a_box_without_the_shard_gets_all_of_it(self):
        self.assertEqual(self.restore(), {"project": PROJECT, "restored": {"block_number": 7}, "captured": "today",
                                          "set_aside": []})
        self.assert_restored()

    def test_a_copy_that_holds_its_database_uncompressed_is_still_restored(self):
        subprocess.run(["zstd", "-q", "-d", "--rm", str(self.copy / "base.tar.zst")], check=True)
        (self.copy / "SHA256SUMS").unlink()
        (self.copy / "capture.json").rename(self.root / "capture.json")
        backup.write_checksums(self.copy)
        (self.root / "capture.json").rename(self.copy / "capture.json")
        self.restore()
        self.assert_restored()

    def test_the_deploy_can_read_the_compiled_classes_of_a_copy_that_closed_them(self):
        closed = self.root / "closed"
        (closed / "native_classes").mkdir(parents=True)
        (closed / "whole").write_text("new chain")
        for directory in (closed / "native_classes", closed):
            directory.chmod(0o700)
        backup.archive(closed, self.copy / "chain.tar.zst")
        (self.copy / "SHA256SUMS").unlink()
        backup.write_checksums(self.copy)
        self.restore()
        self.assertEqual([path.stat().st_mode & 0o777 for path in (self.chain, self.chain / "native_classes")], [0o755] * 2)

    def test_a_chain_no_node_can_run_is_replaced_and_kept_beside_the_new_one(self):
        self.standing(whole=False)
        closed = self.box.files(f"{PROJECT}_public-config")
        closed.mkdir(parents=True)
        (closed / backup.WRITES_CLOSED_FILE).write_text("closed\n")
        data, database, chain = map(Path, self.restore()["set_aside"])
        self.assert_restored()
        self.assertEqual((chain / "torn").read_text(), "old chain")
        self.assertEqual((database / "PG_VERSION").read_text(), "16")
        self.assertEqual((data / "vrf-key.json").read_text(), "old key")
        self.assertEqual((self.box.known, self.box.serving), (set(), {}))
        self.assertFalse((closed / backup.WRITES_CLOSED_FILE).exists())

    def test_a_chain_that_makes_blocks_is_kept_and_its_node_is_never_stopped(self):
        self.standing(whole=True)
        with self.assertRaisesRegex(backup.RestoreRefused, "still makes blocks"):
            self.restore()
        self.assert_kept()
        self.assertNotIn("stop", self.box.calls)

    def test_a_good_chain_whose_services_are_down_is_kept(self):
        self.standing(whole=True, served=False)
        with self.assertRaisesRegex(backup.RestoreRefused, "deploy again instead"):
            self.restore()
        self.assert_kept()
        self.assertEqual(self.box.serving, {})

    def test_a_good_chain_whose_node_needs_more_memory_than_a_restore_test_gets_is_kept(self):
        self.standing(whole=True, served=False)
        run = self.box.do_run

        def killed_for_memory_when_limited(arguments):
            return "" if "--memory" in arguments else run(arguments)

        with patch.object(self.box, "do_run", killed_for_memory_when_limited), \
                self.assertRaisesRegex(backup.RestoreRefused, "deploy again instead"):
            self.restore()
        self.assert_kept()

    def test_a_good_chain_whose_node_misses_answers_is_kept(self):
        self.standing(whole=True, served=False)
        answer, asked = self.box.do_exec, []

        def slow(arguments):
            asked.append(arguments)
            if len(asked) % 3:
                raise subprocess.CalledProcessError(28, arguments)
            return answer(arguments)

        with patch.object(self.box, "do_exec", slow), self.assertRaisesRegex(backup.RestoreRefused, "deploy again instead"):
            self.restore()
        self.assert_kept()

    def test_nothing_is_replaced_while_a_container_holds_the_chain(self):
        self.standing(whole=False)
        self.box.stops = False
        with self.assertRaisesRegex(RuntimeError, "still runs on shard_chain"):
            self.restore()
        self.assert_kept("torn")

    def test_only_a_proven_copy_of_this_chain_is_restored(self):
        self.standing(whole=False)
        for result in ({"passed": False, "capture": "today"}, {"passed": True, "capture": "yesterday"}, {}):
            self.write_verdict(result)
            with self.subTest(result=result), self.assertRaisesRegex(backup.RestoreRefused, "run restore-test"):
                self.restore()
        self.make_copy("OTHER")
        with self.assertRaisesRegex(backup.RestoreRefused, "not REALMS"):
            self.restore()
        self.assertEqual([path.name for path in self.data.parent.iterdir()], ["data"])
        (self.copy / "chain.tar.zst").write_text("damaged")
        with self.assertRaisesRegex(RuntimeError, "does not match its checksum"):
            self.restore()
        self.assert_kept("torn")

    def test_a_copy_that_does_not_fit_replaces_nothing(self):
        self.standing(whole=False)
        extract = backup.extract

        def full(source, target):
            if source.name == "chain.tar.zst":
                raise subprocess.CalledProcessError(2, "tar")
            extract(source, target)

        with patch.object(backup, "extract", full), self.assertRaises(subprocess.CalledProcessError):
            self.restore()
        self.assert_kept("torn")
        self.assertEqual(list(self.root.rglob("*.restoring")), [])

    def test_a_copy_of_another_chain_leaves_an_empty_box_as_it_was(self):
        self.make_copy("OTHER")
        with self.assertRaisesRegex(backup.RestoreRefused, "not REALMS"):
            self.restore()
        self.assertEqual((list(self.data.parent.iterdir()), self.box.calls), ([], []))

    def test_a_killed_restore_is_run_again_past_the_lock_it_left(self):
        lock = self.root / "lock"
        lock.write_text(f"backup restore {PROJECT} 2026-12-14T00:00:00Z\n")
        (self.data.parent / "data.restoring").mkdir()
        with patch.object(backup, "LOCK", lock), patch.object(backup.os, "geteuid", return_value=0), \
                patch.object(backup.os, "umask"), patch.object(backup.signal, "signal"), redirect_stdout(io.StringIO()):
            backup.main(["restore", PROJECT, CHAIN, str(self.data), str(self.copy)])
        self.assert_restored()
        self.assertFalse(lock.exists())

    def test_a_restore_stopped_between_its_moves_is_run_again(self):
        self.standing(whole=False)
        closed = self.box.files(f"{PROJECT}_public-config")
        closed.mkdir(parents=True)
        (closed / backup.WRITES_CLOSED_FILE).write_text("closed\n")
        put = backup.put_in_place

        def stopped(path):
            if path == self.chain:
                backup.stop_on_signal(15, None)
            return put(path)

        with patch.object(backup, "put_in_place", stopped), self.assertRaises(SystemExit):
            self.restore()
        self.assertEqual((self.chain / "torn").read_text(), "old chain")
        self.assertFalse((closed / backup.WRITES_CLOSED_FILE).exists())
        self.restore()
        self.assert_restored()
        self.assertEqual([path.read_text() for path in self.root.glob("run/data.set-aside-*/vrf-key.json")].count("old key"), 1)


class RestoredChainTest(unittest.TestCase):
    """restore_chain on a copied chain; only Docker is faked, the node by what it answers and when it exits."""

    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.box = Box(self.root)
        self.head = {"block_number": 7, "block_hash": "0x7", "new_root": "0x70"}
        for name in ("data", "chain"):
            (self.root / name).mkdir()
            (self.root / name / "whole").write_text("chain")
            backup.archive(self.root / name, self.root / f"{name}.tar.zst")
        self.started = []
        self.enterContext(patch.object(backup, "docker", self.docker))
        self.enterContext(patch.object(backup.time, "sleep"))

    def docker(self, arguments, check=True):
        if arguments[0] == "run":
            self.started.append(arguments)
        return self.box.docker(arguments, check)

    def restored(self, answers_before_it_exits):
        answers = []

        def node(arguments):
            if len(answers) == answers_before_it_exits:
                raise subprocess.CalledProcessError(7, arguments)
            answers.append(arguments)
            request = json.loads(arguments[arguments.index("-d") + 1])
            block = request["method"] == "starknet_getBlockWithTxHashes"
            return json.dumps({"result": self.head if block else 7 + len(answers)})

        record = {"images": {"madara": "image"}, "chain": {"head": self.head, "args": ["--base-path=/data"]}}
        with patch.object(self.box, "do_exec", node):
            return backup.restore_chain(PROJECT, record, self.root, self.root / "scratch")

    def test_a_copy_whose_node_makes_blocks_and_holds_the_captured_head_matches(self):
        self.assertEqual(self.restored(100), {"restored": self.head, "captured": self.head, "matches": True})

    def test_a_node_that_refuses_the_copy_does_not_match_even_when_it_answered_first(self):
        for answers in (0, 1):
            with self.subTest(answers=answers):
                self.assertEqual(self.restored(answers), {"restored": None, "captured": self.head, "matches": False})

    def test_the_restored_node_cannot_take_the_memory_of_the_one_that_serves(self):
        self.restored(100)
        limits = [self.started[0][self.started[0].index(flag) + 1] for flag in ("--memory", "--memory-swap")]
        self.assertEqual(limits, [backup.RESTORE_TEST_MEMORY] * 2)


class CapturedImagesTest(unittest.TestCase):
    NODE = f"ghcr.io/madara-alliance/madara@sha256:{'4' * 64}"

    def docker_output(self, arguments):
        if arguments[0] == "ps":
            return "node-id\nherald-id" if "label=com.docker.compose.project=shard" in arguments else ""
        self.assertEqual(arguments[3:], ["node-id", "herald-id"])
        named = {"{{.Config.Image}}": (self.NODE, f"sha256:{'5' * 64}"), "{{.Image}}": ("sha256:local-1", "sha256:local-2")}
        node, herald = named[arguments[2].split()[-1]]
        return f"madara {node}\nherald {herald}"

    def test_a_copy_names_its_images_so_that_another_machine_can_download_them(self):
        with patch.object(backup, "docker_output", side_effect=self.docker_output):
            self.assertEqual(backup.service_images("shard"), {"madara": self.NODE, "herald": f"sha256:{'5' * 64}"})
            self.assertEqual(backup.service_images("no-shard"), {})


class RestoreCommandTest(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.run_directory = root / "run"
        target = {"runDirectory": str(self.run_directory), "chainName": CHAIN}
        for name, value in {"environment_target": target, "load_inputs": {"shard_name": PROJECT}}.items():
            self.enterContext(patch.object(restore.deploy, name, return_value=value))
        self.enterContext(patch.object(restore, "deployment_revision"))
        self.deployed = self.enterContext(patch.object(restore.deploy, "run", return_value=0))

    def command(self, code, stdout="", stderr=""):
        with patch.object(restore.subprocess, "run",
                          return_value=SimpleNamespace(returncode=code, stdout=stdout, stderr=stderr)) as placed, \
                redirect_stdout(io.StringIO()) as output:
            result = restore.run(["production", "/opt/athanor/backups/s1"])
        return result, placed.call_args.args[0], output.getvalue()

    def test_the_deploy_continues_the_chain_the_copy_brought(self):
        result, command, _ = self.command(0)
        self.assertEqual(result, 0)
        self.assertEqual(command[-5:], ["restore", PROJECT, CHAIN, str(self.run_directory / "data"), "/opt/athanor/backups/s1"])
        self.deployed.assert_called_once_with("production", self.run_directory)

    def test_a_refused_copy_is_never_deployed_and_says_why(self):
        for stdout, stderr, reason in ((json.dumps({"problem": "the chain still makes blocks"}), "", "the chain still makes blocks"),
                                       ("", "Traceback\nRuntimeError: the box lock is held\n", "the box lock is held")):
            with self.subTest(reason=reason):
                result, _, output = self.command(1, stdout, stderr)
                self.assertEqual(result, 1)
                self.assertIn(reason, json.loads(output)["message"])
        self.deployed.assert_not_called()

    def test_only_an_environment_and_a_backup_of_the_box_are_taken(self):
        for arguments in ([], ["dev"], ["staging", "/opt/athanor/backups/s1"], ["dev", "/backup/s1"],
                          ["production", "/opt/athanor/backups/.."]):
            with self.subTest(arguments=arguments), self.assertRaisesRegex(ValueError, "Restore takes"):
                restore.parse_arguments(arguments)


if __name__ == "__main__":
    unittest.main()

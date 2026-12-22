from base64 import b64encode
from contextlib import redirect_stderr, redirect_stdout
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "deploy/shard"))
import backup
import offsite


class Bucket(BaseHTTPRequestHandler):
    """The S3 calls offsite.py makes, held in memory: it answers only signed requests and refuses a damaged upload."""

    def do_PUT(self):
        content = self.rfile.read(int(self.headers["content-length"]))
        if self.headers["content-md5"] != b64encode(hashlib.md5(content).digest()).decode():
            return self.answer(400)
        self.server.objects[self.path] = (content, self.headers["x-amz-meta-source"])
        self.server.uploads.append(self.path)
        self.answer(200)

    def do_HEAD(self):
        self.read()

    def do_GET(self):
        self.read()

    def read(self):
        content, source = self.server.objects.get(self.path, (b"", None))
        self.answer(200 if source else 404, content, source)

    def answer(self, status, content=b"", source=None):
        signed = "Credential=box/" in self.headers.get("authorization", "")
        self.send_response(status if signed else 403)
        self.send_header("content-length", str(len(content)))
        if source:
            self.send_header("x-amz-meta-source", source)
        self.end_headers()
        if self.command == "GET":
            self.wfile.write(content)

    def log_message(self, *_):
        pass


class OffsiteTest(unittest.TestCase):
    def setUp(self):
        directory = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="offsite-", dir="/tmp")))
        self.directory, self.owner = directory, directory / "owner"
        self.owner.mkdir(mode=0o700)
        self.gpg("--quick-generate-key", "owner", "future-default", "default", "never")
        self.public_key = self.export("--export", "owner.pub")
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Bucket)
        self.server.objects, self.server.uploads = {}, []
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.bucket = self.bucket_file("box")
        self.copy = directory / "night"
        self.copy.mkdir()
        (self.copy / "chain.tar.zst").write_bytes(os.urandom(2500))
        (self.copy / "globals.sql").write_text("private rows")
        backup.write_checksums(self.copy)
        (self.copy / "capture.json").write_text("{}")
        self.enterContext(patch.object(offsite, "PIECE_BYTES", 1000))

    def gpg(self, *arguments):
        return subprocess.run(["gpg", "--homedir", str(self.owner), "--batch", "--quiet", "--pinentry-mode", "loopback",
                               "--passphrase", "", *arguments], check=True, capture_output=True).stdout

    def export(self, option, name):
        (self.directory / name).write_bytes(self.gpg("--armor", option))
        return self.directory / name

    def bucket_file(self, access_key):
        path = self.directory / f"{access_key}.json"
        path.write_text(json.dumps({"endpoint": f"http://127.0.0.1:{self.server.server_port}", "bucket": "backups",
                                    "accessKeyId": access_key, "secretAccessKey": "secret"}))
        return path

    def send(self):
        return backup.send(self.copy, self.bucket, self.public_key)["pieces_sent"]

    def fetch(self, dest):
        with patch.dict(os.environ, GNUPGHOME=str(self.owner)):
            backup.fetch("night", self.bucket, dest)

    def test_a_sent_backup_comes_back_whole_and_the_bucket_cannot_read_it(self):
        self.assertEqual(self.send(), {"chain.tar.zst": 3, "globals.sql": 1, "capture.json": 1, "SHA256SUMS": 1})
        self.assertFalse(any(b"private rows" in content for content, _ in self.server.objects.values()))
        back = self.directory / "back"
        self.fetch(back)
        self.assertEqual({path.name: path.read_bytes() for path in back.iterdir()},
                         {path.name: path.read_bytes() for path in self.copy.iterdir()})

    def test_sending_again_sends_only_what_the_bucket_lacks(self):
        self.send()
        self.server.uploads.clear()
        self.assertEqual(set(self.send().values()), {0})
        del self.server.objects["/backups/night/chain.tar.zst.0001.gpg"]
        self.assertEqual(self.send()["chain.tar.zst"], 1)
        self.assertEqual(self.server.uploads, ["/backups/night/chain.tar.zst.0001.gpg"])

    def test_fetching_again_after_a_crash_replaces_a_half_written_file(self):
        self.send()
        back = self.directory / "back"
        self.fetch(back)
        (back / "chain.tar.zst").write_bytes(b"half")
        self.fetch(back)
        self.assertEqual((back / "chain.tar.zst").read_bytes(), (self.copy / "chain.tar.zst").read_bytes())

    def test_a_backup_missing_a_piece_is_refused(self):
        self.send()
        del self.server.objects["/backups/night/chain.tar.zst.0002.gpg"]
        with self.assertRaisesRegex(RuntimeError, "chain.tar.zst does not match its checksum"):
            self.fetch(self.directory / "back")

    def test_the_box_refuses_the_private_half_before_sending(self):
        self.public_key = self.export("--export-secret-keys", "owner.secret")
        with self.assertRaisesRegex(ValueError, "holds a private key"):
            self.send()
        self.assertEqual(self.server.uploads, [])

    def test_a_refused_credential_fails_the_send(self):
        self.bucket = self.bucket_file("other")
        with self.assertRaisesRegex(RuntimeError, "The bucket answered 403"):
            self.send()


class HourlyTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.at(9)
        self.captures = []
        self.enterContext(patch.object(backup, "LOCK", self.root / "stack.lock"))
        self.enterContext(patch.object(backup, "capture", side_effect=self.capture))
        self.outcomes, self.tests = [], []
        self.enterContext(patch.object(backup, "restore_test", side_effect=self.restore_test))
        self.sent = self.enterContext(patch.object(backup, "send", return_value={}))

    def restore_test(self, _project, dest):
        self.tests.append(dest.name)
        result = {"passed": self.outcomes.pop(0) if self.outcomes else True}
        (dest / "restore-test").mkdir(exist_ok=True)
        (dest / "restore-test" / "result.json").write_text(json.dumps(result))
        return result

    def capture(self, _project, _data, dest):
        self.captures.append(dest.name)
        self.night(dest.name)

    def at(self, hour, day=22):
        """The box's clock, on one December day."""
        self.now, self.today = f"hourly-202612{day}T{hour:02}", f"nightly-202612{day}"
        moment = time.strptime(f"202612{day}T{hour:02}", "%Y%m%dT%H")
        self.enterContext(patch.object(backup.time, "gmtime", return_value=moment))

    def copies(self):
        return sorted(path.name for path in self.root.iterdir())

    def sent_names(self):
        return [call.args[0].name for call in self.sent.call_args_list]

    def night(self, name, captured=True, passed=None):
        (self.root / name).mkdir()
        if captured:
            (self.root / name / "capture.json").write_text("{}")
        if passed is not None:
            (self.root / name / "restore-test").mkdir()
            (self.root / name / "restore-test" / "result.json").write_text(json.dumps({"passed": passed}))

    def run_hourly(self):
        with patch.object(backup.os, "geteuid", return_value=0), patch.object(backup.os, "umask"), \
                redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            backup.main(["hourly", "shard", "/data", str(self.root), "/bucket.json", "/owner.pub"])

    def test_the_box_holds_the_newest_twelve_hours_and_the_newest_day_and_touches_nothing_else(self):
        self.night("s1-20261212")
        self.night("nightly-20261220", passed=True)
        for hour in range(24):
            self.at(hour, day=21)
            self.run_hourly()
        for hour in range(3):
            self.at(hour)
            self.run_hourly()
        hours = [f"hourly-20261221T{hour}" for hour in range(15, 24)] + [f"hourly-20261222T0{hour}" for hour in range(3)]
        self.assertEqual(self.copies(), [*hours, "nightly-20261222", "s1-20261212"])

    def test_every_hour_leaves_the_box_and_the_days_first_leaves_once_more_as_the_day(self):
        self.run_hourly()
        self.at(10)
        self.run_hourly()
        self.assertEqual(self.sent_names(), ["hourly-20261222T09", "nightly-20261222", "hourly-20261222T10"])

    def test_the_days_copy_is_the_hours_files_and_outlives_them(self):
        self.run_hourly()
        hour, day = self.root / self.now, self.root / self.today
        self.assertTrue(os.path.samestat((hour / "capture.json").stat(), (day / "capture.json").stat()))
        shutil.rmtree(hour)
        self.assertTrue(backup.passed(day))

    def test_a_day_that_did_not_leave_the_box_leaves_with_the_next_hour(self):
        self.sent.side_effect = [{}, RuntimeError("The bucket answered 500"), {}, {}]
        with self.assertRaises(RuntimeError):
            self.run_hourly()
        self.at(10)
        self.run_hourly()
        self.assertEqual(self.sent_names()[2:], ["hourly-20261222T10", "nightly-20261222"])

    def test_a_second_run_the_same_hour_sends_again_without_capturing_again(self):
        self.sent.side_effect = [RuntimeError("The bucket answered 500"), {}, {}]
        with self.assertRaises(RuntimeError):
            self.run_hourly()
        self.run_hourly()
        self.assertEqual(self.captures, [self.now])
        self.assertEqual(self.sent_names(), [self.now, self.now, self.today])

    def test_a_capture_cut_short_is_taken_again(self):
        self.night(self.now, captured=False)
        self.run_hourly()
        self.assertEqual(self.captures, [self.now])

    def test_a_day_cut_short_while_it_was_named_is_named_again(self):
        self.night(f".{self.today}", captured=False)
        self.run_hourly()
        self.assertEqual(self.copies(), [self.now, self.today])

    def test_a_second_run_leaves_the_copy_a_running_one_is_writing(self):
        self.night(self.now, captured=False)
        (self.root / self.now / "base.tar").write_text("half")
        with backup.isolated_stack_lock("backup hourly shard", backup.LOCK):
            with self.assertRaisesRegex(RuntimeError, "is held: backup hourly shard"):
                self.run_hourly()
            self.assertEqual((self.root / self.now / "base.tar").read_text(), "half")
            self.assertTrue(backup.LOCK.exists())

    def test_an_hour_whose_copy_the_node_refuses_is_captured_again_and_the_good_one_sent(self):
        self.outcomes = [False, True]
        self.run_hourly()
        self.assertEqual((self.captures, self.tests), ([self.now] * 2, [self.now] * 2))
        self.assertTrue(backup.passed(self.sent.call_args.args[0]))

    def test_hours_no_copy_opens_send_nothing_and_remove_no_copy_that_passed(self):
        hours = [f"hourly-20261221T{hour}" for hour in range(12, 24)]
        for name in [*hours, "nightly-20261221"]:
            self.night(name, passed=True)
        for hour in (9, 10):
            self.at(hour)
            self.outcomes = [False] * backup.CAPTURES_PER_RUN
            with self.assertRaisesRegex(RuntimeError, "none of 3 captures passed its restore test"):
                self.run_hourly()
            self.assertEqual(self.copies(), [*hours, self.now, "nightly-20261221"])
        self.sent.assert_not_called()
        self.at(11)
        self.run_hourly()
        self.assertEqual(self.copies(), [*hours[1:], self.now, self.today])

    def test_a_copy_whose_test_was_cut_short_does_not_count_as_one_of_the_twelve(self):
        self.night("hourly-20261222T08")
        self.run_hourly()
        self.assertEqual(self.copies(), [self.now, self.today])

    def run_keep(self):
        with patch.object(backup.os, "geteuid", return_value=0), patch.object(backup.os, "umask"), \
                redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as exit:
            backup.main(["keep", "shard", "/data", str(self.root / "before-node")])
        return exit.exception.code

    def test_a_copy_kept_for_the_older_node_is_captured_until_one_passes_and_then_left_alone(self):
        self.night("before-node", captured=False)
        self.outcomes = [False] * backup.CAPTURES_PER_RUN + [False, True]
        self.assertEqual([self.run_keep() for _ in range(3)], [1, 0, 0])
        self.assertEqual((self.captures, self.tests), (["before-node"] * 5, ["before-node"] * 5))
        self.assertFalse(backup.LOCK.exists())

    def killed_run_of(self, holder):
        """A process that dies by SIGKILL while it holds the lock as `holder`."""
        code = ("import os, sys; from pathlib import Path; from stack_lock import isolated_stack_lock\n"
                "with isolated_stack_lock(sys.argv[1], Path(sys.argv[2])): os.kill(os.getpid(), 9)")
        killed = subprocess.run([sys.executable, "-c", code, holder, str(backup.LOCK)],
                                cwd=Path(backup.__file__).parent)
        self.assertEqual(killed.returncode, -9)
        self.assertTrue(backup.LOCK.exists())

    def test_the_hour_after_a_killed_run_goes_through(self):
        self.killed_run_of("backup hourly shard")
        self.run_hourly()
        self.assertEqual(self.captures, [self.now])
        self.assertFalse(backup.LOCK.exists())

    def test_the_lock_of_a_killed_deploy_is_left_for_its_operator(self):
        self.killed_run_of("deploy shard")
        with self.assertRaisesRegex(RuntimeError, "is held: deploy shard"):
            self.run_hourly()
        self.assertEqual(self.captures, [])


    def test_a_lock_nobody_flocks_holds_the_box_for_an_hourly_run_as_for_a_deploy(self):
        """What a deploy from a checkout older than the flock holds, and the empty file a bare flock command leaves."""
        for held in ("deploy production 2026-12-12T08:30:00Z\n", ""):
            with self.subTest(held=held):
                backup.LOCK.write_text(held)
                taken = backup.LOCK.stat()
                with self.assertRaisesRegex(RuntimeError, "is held"):
                    self.run_hourly()
                with self.assertRaisesRegex(RuntimeError, "is held"), backup.isolated_stack_lock("deploy", backup.LOCK):
                    pass
                self.assertTrue(os.path.samestat(backup.LOCK.stat(), taken))
                self.assertEqual(backup.LOCK.read_text(), held)
        self.assertEqual(self.captures, [])

    def test_a_dead_runs_lock_is_taken_back_by_that_shards_hourly_run_alone(self):
        self.killed_run_of("backup hourly shard")
        left = backup.LOCK.read_text()
        for holder in ("deploy shard", "backup capture shard", "backup hourly shard"):
            with self.assertRaisesRegex(RuntimeError, "is held: backup hourly shard"), \
                    backup.isolated_stack_lock(holder, backup.LOCK):
                pass
        backup.release_abandoned("backup hourly other", backup.LOCK)
        self.assertEqual(backup.LOCK.read_text(), left)
        self.run_hourly()
        self.assertEqual(self.captures, [self.now])

    def test_only_the_hard_link_that_takes_the_lock_creates_its_path(self):
        seen = []

        def refused_link(draft, path):
            seen.append((Path(draft).read_text().split()[:3], path.exists()))
            raise PermissionError("no link")

        backup.release_abandoned("backup hourly shard", backup.LOCK)
        self.assertEqual(list(self.root.iterdir()), [])
        with patch("stack_lock.os.link", refused_link), self.assertRaisesRegex(PermissionError, "no link"):
            self.run_hourly()
        self.assertEqual(seen, [(["backup", "hourly", "shard"], False)])
        self.assertEqual(list(self.root.iterdir()), [])


class HourlyUnitTest(unittest.TestCase):
    def test_the_unit_backs_up_the_production_shard(self):
        deploy = Path(__file__).resolve().parents[2]
        unit = (deploy / "athanor/host/shard-backup.service").read_text()
        command = next(line for line in unit.splitlines() if line.startswith("ExecStart=")).split()
        production = json.loads((deploy / "first/environments.json").read_text())["production"]
        shard = json.loads((deploy / "release/production.json").read_text())["shard_name"]
        with patch.object(backup, "hourly", return_value=[]) as hourly, redirect_stdout(io.StringIO()), \
                patch.object(backup.os, "geteuid", return_value=0), patch.object(backup.os, "umask"):
            backup.main(command[2:])
        self.assertEqual(hourly.call_args.args[:3], (shard, Path(production["runDirectory"]) / "data", Path("/backup")))
        timer = (deploy / "athanor/host/shard-backup.timer").read_text()
        self.assertIn("OnCalendar=*-*-* *:30:00 UTC", timer.splitlines())
        self.assertIn(f"ExecStopPost=-/usr/bin/docker unpause {shard}-madara-1", unit.splitlines())


class CompressedOutputTest(unittest.TestCase):
    """docker_to_archive with a shell script standing in for the docker command."""

    def archive(self, script):
        directory = Path(self.enterContext(tempfile.TemporaryDirectory()))
        docker = directory / "docker"
        docker.write_text(f"#!/bin/sh\n{script}\n")
        docker.chmod(0o755)
        with patch.dict(os.environ, PATH=f"{directory}:{os.environ['PATH']}"):
            backup.docker_to_archive(["exec"], directory / "base.tar.zst")
        return subprocess.check_output(["zstd", "-q", "-d", "-c", str(directory / "base.tar.zst")])

    def test_the_file_holds_what_the_command_wrote(self):
        self.assertEqual(self.archive("printf database"), b"database")

    def test_a_command_that_fails_halfway_fails_the_capture(self):
        with self.assertRaises(subprocess.CalledProcessError):
            self.archive("printf data; exit 3")


class LiveChainCopyTest(unittest.TestCase):
    """capture_chain on a directory standing in for the node's volume; only Docker and the node's answers are faked."""

    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.volume, self.dest, self.calls = root / "chain/_data", root / "copy", []
        (self.volume / "db").mkdir(parents=True)
        self.dest.mkdir()
        (self.volume / "db/000001.sst").write_text("table")
        (self.volume / "db/000002.log").write_text("before")
        for name, value in {"volume_path": self.volume, "node_block": {"block_number": 7}, "container_args": []}.items():
            self.enterContext(patch.object(backup, name, return_value=value))
        self.enterContext(patch.object(backup, "docker", side_effect=lambda command: self.calls.append(command[0])))

    def test_the_copy_holds_the_files_as_they_were_at_the_freeze(self):
        archive = backup.archive

        def node_runs_on(source, target):
            (self.volume / "db/000001.sst").unlink()
            with open(self.volume / "db/000002.log", "a") as log:
                log.write(" after")
            archive(source, target)

        cut = backup.cut_to_length

        def append_then_cut(lengths):
            with open(self.volume / "db/000002.log", "a") as log:
                log.write(" during")
            cut(lengths)

        with patch.object(backup, "archive", node_runs_on), patch.object(backup, "cut_to_length", append_then_cut):
            record = backup.capture_chain("shard", self.dest)
        self.assertEqual(self.calls, ["pause", "unpause"])
        self.assertEqual(record["head"], {"block_number": 7})
        backup.extract(self.dest / "chain.tar.zst", self.dest / "restored")
        self.assertEqual((self.dest / "restored/db/000001.sst").read_text(), "table")
        self.assertEqual((self.dest / "restored/db/000002.log").read_text(), "before")
        self.assertEqual((self.volume / "db/000002.log").read_text(), "before during after")
        self.assertEqual([path.name for path in self.volume.parent.iterdir()], ["_data"])

    def test_the_copy_keeps_who_may_read_each_directory(self):
        modes = {"db": 0o700, "native_classes": 0o755}
        for name, mode in modes.items():
            (self.volume / name).mkdir(exist_ok=True)
            (self.volume / name).chmod(mode)
        backup.capture_chain("shard", self.dest)
        backup.extract(self.dest / "chain.tar.zst", self.dest / "restored")
        self.assertEqual({name: (self.dest / "restored" / name).stat().st_mode & 0o777 for name in modes}, modes)

    def test_a_table_file_the_node_drops_while_it_is_read_does_not_fail_the_copy(self):
        table = self.volume / "db/000001.sst"
        table.write_bytes(os.urandom(100 << 20))
        finished = threading.Event()

        def touch():
            while not finished.is_set():
                os.link(table, self.volume / "db/other")
                (self.volume / "db/other").unlink()

        toucher = threading.Thread(target=touch)
        toucher.start()
        self.addCleanup(toucher.join)
        self.addCleanup(finished.set)
        plain = subprocess.run(["tar", "-C", str(self.volume), "-cf", str(self.dest / "plain.tar"), "."])
        self.assertEqual(plain.returncode, 1)
        backup.archive(self.volume, self.dest / "chain.tar.zst")
        backup.extract(self.dest / "chain.tar.zst", self.dest / "restored")
        self.assertEqual((self.dest / "restored/db/000001.sst").read_bytes(), table.read_bytes())

    def test_an_archive_tar_cannot_make_fails_the_capture(self):
        with self.assertRaises(subprocess.CalledProcessError):
            backup.archive(self.volume / "gone", self.dest / "chain.tar.zst")

    def test_a_copy_stopped_during_the_freeze_lets_the_node_run_and_leaves_no_links(self):
        link = backup.link_files

        def stopped(source, links):
            link(source, links)
            backup.stop_on_signal(15, None)

        with patch.object(backup, "link_files", stopped), self.assertRaises(SystemExit):
            backup.capture_chain("shard", self.dest)
        self.assertEqual(self.calls, ["pause", "unpause"])
        self.assertEqual([path.name for path in self.volume.parent.iterdir()], ["_data"])


if __name__ == "__main__":
    unittest.main()

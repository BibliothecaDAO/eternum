from contextlib import nullcontext, redirect_stdout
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
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "deploy/shard"))
import backup
import final_copy

COPY = "/opt/athanor/backups/season-1-final"
HEAD = {"block_number": 9, "block_hash": "0x9", "new_root": "0x99"}


class FinalCopyTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.original = self.root / "production"
        self.original.mkdir()
        (self.original / "compose.yml").write_text("services: {}\n")
        (self.original / ".env").write_text("SHARD_NAME=realms-production\nCHAIN_ID=SEASON_1\nPLAYER_CAPACITY=2000\n")
        self.copy = self.root / "production-beside"
        self.commands, self.node_runs, self.answers = [], False, {}
        self.enterContext(patch.object(final_copy.deploy, "environment_target", side_effect=lambda environment: {"runDirectory": str(self.root / environment)}))
        self.enterContext(patch.object(final_copy.shard, "isolated_stack_lock", return_value=nullcontext()))
        self.enterContext(patch.object(final_copy.deploy, "running", side_effect=lambda *_: ["node"] if self.node_runs else []))
        self.enterContext(patch.object(final_copy.subprocess, "run", side_effect=self.box))

    def box(self, command, **_):
        words = [str(word) for word in command]
        if "backup.py" in " ".join(words):
            tool = words[words.index(next(word for word in words if word.endswith("backup.py"))) + 1:]
            self.commands.append(" ".join(tool))
            code, answer = self.answers.get(tool[0], (0, {}))
            return subprocess.CompletedProcess(command, code, json.dumps(answer), "")
        if "rm" in words:
            self.commands.append("delete " + words[-1])
            return subprocess.CompletedProcess(command, 0, "", "")
        self.commands.append(" ".join(words[words.index("--project-directory") + 2:]))
        return subprocess.CompletedProcess(command, 0, "", "")

    def run_copy(self, *arguments):
        output = io.StringIO()
        with redirect_stdout(output):
            code = final_copy.run(list(arguments))
        return code, json.loads(output.getvalue())

    def start_taken(self):
        self.run_copy("take", "production", COPY)
        self.commands.clear()
        return self.run_copy("start", "production", COPY)

    def test_the_copy_starts_under_its_own_name_and_ports_and_closed_to_writes(self):
        code, answer = self.start_taken()
        self.assertEqual((code, answer), (0, {"running": "realms-production-beside", "HERALD_PORT": 18081, "RPC_PORT": 18080}))
        self.assertEqual(self.commands, [
            f"restore realms-production-beside SEASON_1 {self.copy}/data {COPY}",
            "run --rm --no-deps prepare", "up -d", "quiesce realms-production-beside"])
        self.assertEqual((self.copy / ".env").read_text(),
                         "SHARD_NAME=realms-production-beside\nCHAIN_ID=SEASON_1\nPLAYER_CAPACITY=2000\n"
                         "HERALD_PORT=18081\nRPC_PORT=18080\n")

    def test_production_s_closed_shard_is_captured_proven_and_sent_off_the_box(self):
        self.assertEqual(self.run_copy("close", "production")[0], 0)
        self.answers["verify"] = (0, {"verified": True, "problems": []})
        self.assertEqual(self.run_copy("take", "production", COPY), (0, {"backup": COPY, "verified": True, "problems": []}))
        self.assertEqual(self.run_copy("reopen", "production")[0], 0)
        self.assertEqual(self.commands, [
            "quiesce realms-production", f"keep realms-production {self.original}/data {COPY}",
            f"verify realms-production {COPY}",
            f"send {COPY} /etc/shard-backup/bucket.json /etc/shard-backup/owner.pub", "reopen realms-production"])

    def test_a_copy_that_does_not_verify_is_never_sent(self):
        self.answers["verify"] = (1, {"verified": False, "problems": ["2 transactions were accepted after the capture"]})
        code, answer = self.run_copy("take", "production", COPY)
        self.assertEqual(code, 1)
        self.assertIn("2 transactions were accepted after the capture", answer["message"])
        self.assertNotIn("send", [command.split(" ")[0] for command in self.commands])

    def test_a_copy_whose_sending_failed_is_not_taken_until_a_second_take_sends_it(self):
        self.answers["send"] = (1, {"problem": "The bucket answered 500"})
        self.assertEqual(self.run_copy("take", "production", COPY)[0], 1)
        code, answer = self.run_copy("start", "production", COPY)
        self.assertEqual(code, 1)
        self.assertIn("run final-copy take again", answer["message"])
        self.answers.clear()
        self.assertEqual(self.run_copy("take", "production", COPY)[0], 0)
        self.assertEqual(json.loads((self.root / "taken-season-1-final/taken.json").read_text()), {"backup": COPY})
        self.assertEqual(self.run_copy("start", "production", COPY)[0], 0)

    def test_a_copy_no_longer_there_starts_again_once_another_chain_runs_in_the_shard_s_place(self):
        self.start_taken()
        self.copy.rename(self.root / "gone")
        (self.original / ".env").write_text("SHARD_NAME=realms-production\nCHAIN_ID=REALMS\n")
        (self.original / "compose.yml").write_text("services: {next: {}}\n")
        self.commands.clear()
        self.assertEqual(self.run_copy("start", "production", COPY)[0], 0)
        self.assertEqual(self.commands[0], f"restore realms-production-beside SEASON_1 {self.copy}/data {COPY}")
        self.assertEqual((self.copy / "compose.yml").read_text(), "services: {}\n")

    def test_a_second_start_keeps_the_running_chain_and_needs_nothing_of_the_original(self):
        self.start_taken()
        (self.original / ".env").write_text("SHARD_NAME=realms-production\nCHAIN_ID=REALMS\n")
        self.commands.clear()
        self.node_runs = True
        self.assertEqual(self.run_copy("start", "production", COPY)[0], 0)
        self.assertEqual(self.commands, ["run --rm --no-deps prepare", "up -d", "quiesce realms-production-beside"])
        self.assertIn("CHAIN_ID=SEASON_1", (self.copy / ".env").read_text())

    def test_a_copy_that_equals_the_shard_is_recorded_and_one_that_differs_is_not(self):
        self.start_taken()
        self.answers["compare"] = (1, {"problems": ["public.herald_history_events: 1 rows missing in the copy, 0 only there"]})
        code, answer = self.run_copy("compare", "production", COPY)
        self.assertEqual(code, 1)
        self.assertIn("1 rows missing in the copy", answer["message"])
        self.assertFalse((self.copy / "compared.json").exists())
        self.answers["compare"] = (0, {"block": HEAD, "stored_rows": 5, "problems": []})
        self.assertEqual(self.run_copy("compare", "production", COPY)[0], 0)
        self.assertEqual(json.loads((self.copy / "compared.json").read_text()),
                         {"backup": COPY, "block": HEAD, "stored_rows": 5, "problems": []})

    def test_remove_takes_the_copy_alone_and_runs_again_on_nothing(self):
        self.start_taken()
        self.commands.clear()
        self.assertEqual(self.run_copy("remove", "production")[0], 0)
        self.assertEqual(self.commands, ["down --volumes --remove-orphans", f"delete {self.copy}"])

    def kept(self):
        kept = self.root / "production-kept"
        self.original.rename(kept)
        (kept / ".env").write_text("SHARD_NAME=realms-production-kept\nCHAIN_ID=SEASON_1\n")
        return kept

    def test_a_kept_shard_is_put_back_until_another_chain_stands_in_its_place(self):
        kept = self.kept()
        record = self.root / "teardown-SEASON_1.json"
        record.write_text("{}")
        with patch.object(final_copy, "LOGS", self.root), patch.object(final_copy.kept_shard, "volumes", return_value=[]):
            for _ in range(2):
                self.assertEqual(self.run_copy("put-back", "production"), (0, {"running": "realms-production", "chain": "SEASON_1"}))
            self.assertFalse(kept.exists() or record.exists())
            self.assertEqual(self.commands, ["run --rm --no-deps prepare", "up -d"] * 2)
            self.kept()
            self.original.mkdir()
            self.commands.clear()
            code, answer = self.run_copy("put-back", "production")
        self.assertEqual((code, self.commands), (1, []))
        self.assertIn("already holds a shard", answer["message"])

    def test_a_kept_shard_is_deleted_only_once_a_chain_runs_in_its_place(self):
        kept = self.kept()
        with patch.object(final_copy.kept_shard, "docker", side_effect=self.docker):
            self.assertIn("it was not deleted", self.run_copy("delete-kept", "production")[1]["message"])
            self.original.mkdir()
            (self.original / ".env").write_text("SHARD_NAME=realms-production\nCHAIN_ID=REALMS\n")
            self.assertEqual(self.run_copy("delete-kept", "production")[0], 1)
            self.assertEqual(self.commands, [])
            self.node_runs = True
            self.assertEqual(self.run_copy("delete-kept", "production")[0], 0)
        self.assertEqual(self.commands, ["volume rm realms-production-kept_chain", f"delete {kept}"])

    def test_a_kept_shard_keeps_what_a_repair_set_aside_through_both_moves(self):
        volumes = self.root / "volumes"
        old, new = volumes / "realms-dev_chain", volumes / "realms-dev-kept_chain"
        (old / "_data").mkdir(parents=True)
        (old / "_data" / "repaired").touch()
        (old / "_data.set-aside-1").mkdir()
        (old / "_data.set-aside-1" / "original").touch()

        def docker(*arguments):
            folder = volumes / arguments[-1]
            if arguments[1] == "create":
                (folder / "_data").mkdir(parents=True, exist_ok=True)
            elif arguments[1] == "rm":
                shutil.rmtree(folder)
            return f"{folder / '_data'}\n"

        with (patch.object(final_copy.kept_shard, "docker", side_effect=docker),
              patch.object(final_copy.kept_shard, "exists", side_effect=os.path.exists),
              patch.object(final_copy.kept_shard, "as_root", side_effect=lambda *command: subprocess.check_call(command))):
            for volume, project, moved, target in ((old, "realms-dev", "realms-dev-kept", new), (new, "realms-dev-kept", "realms-dev", old)):
                final_copy.kept_shard.move_volume(volume.name, project, moved)
                self.assertFalse(volume.exists())
                self.assertEqual(sorted(str(path.relative_to(target)) for path in target.rglob("*") if path.is_file()),
                                 ["_data.set-aside-1/original", "_data/repaired"])

    def docker(self, *arguments):
        if arguments[:2] == ("volume", "ls"):
            self.assertEqual(arguments[-1], "label=com.docker.compose.project=realms-production-kept")
            return "realms-production-kept_chain\n"
        self.commands.append(" ".join(arguments))
        return ""

    def test_other_arguments_are_refused(self):
        for arguments in ([], ["start", "production"], ["start", "staging", COPY], ["compare", "dev", "/tmp/copy"],
                          ["remove", "production", COPY], ["close", "dev", COPY], ["take", "dev"], ["stop", "dev"]):
            with self.subTest(arguments=arguments), self.assertRaisesRegex(ValueError, "Final copy takes"):
                final_copy.parse_arguments(arguments)


class Herald:
    """One Herald's answers: game 1 is running with a model too large for one answer, game 2 is finished."""

    def __init__(self, rows, review):
        self.answers = {
            "/games": (200, {"games": [{"game_id": 2}, {"game_id": 1}]}),
            "/manifest": (200, {"releases": {"43": {"schema": "s"}}}),
            "/schemas/s": (200, {"models": [{"name": "Tile"}, {"name": "Seal"}]}),
            "/games/1/snapshot?models=Seal": (200, {"models": [{"model": "Seal", "rows": rows}]}),
            "/games/1/snapshot?models=Tile": (413, {"error": "too_large"}),
            "/games/2/snapshot?models=Seal": (409, {"error": "game_finalized"}),
            "/games/2/review/snapshot": (200, {"models": [{"model": "Seal", "rows": review}]}),
        }
        answers = self.answers

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                status, body = answers[self.path]
                self.send_response(status)
                self.end_headers()
                self.wfile.write(json.dumps(body).encode())

            def log_message(self, *_):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.address = f"127.0.0.1:{self.server.server_port}"

    def close(self):
        self.server.shutdown()
        self.server.server_close()


class CompareTest(unittest.TestCase):
    def setUp(self):
        self.dest = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (self.dest / "capture.json").write_text(json.dumps({"chain": {"head": HEAD}}))
        self.tables = {shard: {"public.herald_history_events": ["a", "b", "b"], "public.herald_history_progress": [shard]}
                       for shard in ("shard", "copy")}
        self.closed, self.later, self.heralds = {"shard": True, "copy": True}, {"shard": 0, "copy": 0}, {}
        for name, replaced in {
            "writes_closed": lambda project: self.closed[project],
            "node_block": lambda *_: HEAD,
            "transactions_after": lambda container, _: self.later[container.split("-")[0]],
            "table_counts": lambda container, _: "\n".join(
                f"{table}|{len(rows)}" for table, rows in self.tables[container.split("-")[0]].items()),
            "docker_to_file": self.read_table,
            "docker_output": lambda arguments: self.heralds[arguments[1].split("-")[0]].address,
        }.items():
            self.enterContext(patch.object(backup, name, side_effect=replaced))
        self.serve("shard")
        self.serve("copy")

    def serve(self, shard, rows=({"key": "1"},), review=({"key": "2"}, {"key": "3"})):
        if shard in self.heralds:
            self.heralds.pop(shard).close()
        self.heralds[shard] = Herald(list(rows), list(review))
        self.addCleanup(self.heralds[shard].close)

    def read_table(self, arguments, path):
        table = arguments[-1].split(" FROM ")[1].split(" ")[0]
        path.write_text("".join(f"{row}\n" for row in sorted(self.tables[arguments[1].split("-")[0]][table])))

    def compare(self):
        return backup.compare("shard", "copy", self.dest)

    def test_two_equal_shards_are_counted_and_what_was_not_served_whole_is_named(self):
        self.assertEqual(self.compare(), {"block": HEAD, "stored_rows": 3, "served_rows": 3,
                                          "not_served_whole": ["game 1 Tile"], "problems": []})

    def test_one_stored_row_lost_or_changed_is_a_difference(self):
        self.tables["copy"]["public.herald_history_events"] = ["a", "b"]
        self.assertEqual(self.compare()["problems"], ["public.herald_history_events: 1 rows missing in the copy, 0 only there"])
        self.tables["copy"]["public.herald_history_events"] = ["a", "b", "c"]
        self.assertEqual(self.compare()["problems"], ["public.herald_history_events: 1 rows missing in the copy, 1 only there"])

    def test_a_table_only_one_has_is_a_difference(self):
        self.tables["shard"]["public.kept"] = []
        self.assertEqual(self.compare()["problems"], ["public.kept: only one of the two has it"])

    def test_a_row_served_otherwise_is_a_difference_in_a_running_game_and_in_a_finished_one(self):
        self.serve("copy", rows=[{"key": "9"}])
        self.assertEqual(self.compare()["problems"], ["game 1 as served: 1 rows missing in the copy, 1 only there"])
        self.serve("copy", review=[{"key": "2"}])
        self.assertEqual(self.compare()["problems"], ["game 2 as served: 1 rows missing in the copy, 0 only there"])

    def test_nothing_is_compared_while_either_takes_writes_or_moved_on(self):
        self.closed["shard"] = False
        self.assertEqual(self.compare(), {"problems": ["shard: its writes are not closed"]})
        self.closed["shard"], self.later["copy"] = True, 4
        self.assertEqual(self.compare(), {"problems": ["copy: 4 transactions after the copy's head"]})


if __name__ == "__main__":
    unittest.main()

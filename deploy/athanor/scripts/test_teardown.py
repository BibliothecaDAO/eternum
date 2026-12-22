import importlib.util
import io
import os
from pathlib import Path
import unittest
import json
import shutil
import subprocess
import sys
import tempfile
from contextlib import ExitStack, nullcontext
from unittest.mock import patch
import urllib.error

import teardown

BACKUP = "/opt/athanor/backups/s0-20261102"

spec = importlib.util.spec_from_file_location("operator_command", Path(__file__).with_name("operator-command.py"))
operator_command = importlib.util.module_from_spec(spec)
spec.loader.exec_module(operator_command)


def target(environment, run):
    return {"runDirectory": str(run), "environment": environment, "origin": "https://play.test", "chainName": "REALMS"}


def listed(name):
    return patch.object(teardown.deploy, "service_json",
                        return_value={"shard": {"chainId": "0x0" + name.encode("ascii").hex()}})


class TeardownBoundaryTest(unittest.TestCase):
    def test_other_environments_and_unverifiable_backups_are_refused_before_credentials_or_files(self):
        for arguments in (["production"], ["staging"], [""], ["dev/../production"], ["dev", "/tmp/s0"],
                          ["production", "/tmp/s0"], ["production", "/opt/athanor/backups/.."],
                          ["production", "/opt/athanor/backups/a/b"], ["production", "s0"]):
            with self.subTest(arguments=arguments), patch.object(operator_command, "operator_environment") as credential:
                with self.assertRaisesRegex(ValueError, "Teardown takes dev, or production"):
                    operator_command.run("teardown", arguments)
                credential.assert_not_called()
            with patch.object(teardown.Path, "mkdir") as mkdir:
                with self.assertRaisesRegex(ValueError, "Teardown takes dev, or production"):
                    teardown.run(arguments)
                mkdir.assert_not_called()

    def test_dev_takes_the_same_backup_to_rehearse_production(self):
        self.assertEqual(teardown.parse_arguments(["dev"]), ("dev", None))
        self.assertEqual(teardown.parse_arguments(["dev", "/opt/athanor/backups/rehearsal"]),
                         ("dev", Path("/opt/athanor/backups/rehearsal")))

    def production(self, root):
        """A production run directory, its settings and an empty logs directory, all under `root`."""
        run = root / "run"
        run.mkdir()
        (run / ".env").write_text("SHARD_NAME=realms-production\nCHAIN_ID=PRODUCTION_1\n")
        (run / "compose.yml").write_text("services: {}\n")
        (run / "deploy-1.log").write_text("deployed\n")
        settings = root / "deploy/first"
        settings.mkdir(parents=True)
        (settings / "environments.json").write_text(
            json.dumps({"production": target("production", run)}))
        (root / "logs").mkdir()
        return run

    def boundaries(self, root, commands):
        return [patch.object(teardown.shard, "ROOT", root), patch.object(teardown, "LOGS", root / "logs"),
                listed("ANOTHER_CHAIN"),
                patch.object(teardown.shard, "isolated_stack_lock", return_value=nullcontext()),
                patch.object(teardown.subprocess, "run", side_effect=commands)]

    def run_teardown(self, root, commands):
        with ExitStack() as stack:
            for boundary in self.boundaries(root, commands):
                stack.enter_context(boundary)
            teardown.teardown(["production", BACKUP], lambda stage: None)

    def stack(self, verifies=True, down_fails=False):
        """The shard's box as teardown's commands see it: its node runs until compose down stops it, and can be asked
        unless Docker's daemon is unreachable."""
        state = {"runs": True, "verifies": verifies, "down_fails": down_fails, "daemon": True, "calls": []}
        def run(command, **kwargs):
            if "verify" in command:
                state["calls"].append("verify")
                code = 0 if state["verifies"] else 1
                return subprocess.CompletedProcess(command, code, '{"problems": ["the shard still accepts writes"]}', "")
            state["calls"].append(" ".join(command[command.index("down"):]))
            if state["down_fails"]:
                raise subprocess.CalledProcessError(1, command)
            state["runs"] = False
            return subprocess.CompletedProcess(command, 0, "", "")
        def running(*_):
            if not state["daemon"]:
                raise subprocess.CalledProcessError(1, "docker")
            return ["node"] if state["runs"] else []
        self.enterContext(patch.object(teardown.deploy, "running", side_effect=running))
        self.enterContext(patch.object(teardown.kept_shard, "volumes", return_value=[]))
        return state, run

    STOPPED = "down --remove-orphans --timeout 300"

    def test_production_is_stopped_only_after_its_backup_verifies_and_is_kept_whole(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            run = self.production(root)
            state, commands = self.stack(verifies=False)
            with self.assertRaisesRegex(ValueError, "does not verify; nothing was removed: .*still accepts writes"):
                self.run_teardown(root, commands)
            self.assertTrue((run / ".env").exists())
            self.assertEqual(list((root / "logs").iterdir()), [])
            state["verifies"] = True
            original = commands
            def verified(command, **kwargs):
                if "down" in command:
                    self.assertEqual(json.loads((root / "logs/teardown-production.json").read_text()),
                                     {"project": "realms-production", "chain_id": "PRODUCTION_1", "backup": BACKUP})
                return original(command, **kwargs)
            state["calls"].clear()
            self.run_teardown(root, verified)
            self.assertFalse(run.exists())
            self.assertEqual(state["calls"], ["verify", self.STOPPED])
            self.assertEqual((root / "run-kept/deploy-1.log").read_text(), "deployed\n")
            self.assertEqual((root / "run-kept/.env").read_text(), "SHARD_NAME=realms-production-kept\nCHAIN_ID=PRODUCTION_1\n")
            self.assertFalse((root / "logs/teardown-production.json").exists())
            self.assertEqual(json.loads((root / "logs/teardown-PRODUCTION_1.json").read_text())["backup"], BACKUP)

    def test_a_teardown_stopped_after_its_node_finishes_on_a_rerun(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            run = self.production(root)
            state, commands = self.stack()
            for moved in (False, True):
                def stopped(directory, new_directory):
                    raise OSError("the box went down")
                if moved:
                    state["verifies"] = False
                state["calls"].clear()
                with patch.object(Path, "rename", stopped), self.assertRaisesRegex(OSError, "the box went down"):
                    self.run_teardown(root, commands)
                self.assertEqual(state["calls"], ([] if moved else ["verify"]) + [self.STOPPED])
                self.assertTrue(run.exists())
            self.run_teardown(root, commands)
            self.assertFalse(run.exists())
            self.assertTrue((root / "run-kept").exists())
            self.assertTrue((root / "logs/teardown-PRODUCTION_1.json").exists())

    def test_the_chain_in_a_kept_shard_s_place_is_deleted_after_its_own_backup_and_the_kept_one_stays(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            run = self.production(root)
            kept = root / "run-kept"
            kept.mkdir()
            (kept / ".env").write_text("SHARD_NAME=realms-production-kept\nCHAIN_ID=SEASON_1\n")
            state, commands = self.stack(verifies=False)
            with self.assertRaisesRegex(ValueError, "does not verify; nothing was removed"):
                self.run_teardown(root, commands)
            self.assertTrue((run / ".env").exists())
            state["verifies"] = True
            state["calls"].clear()
            self.run_teardown(root, commands)
            self.assertEqual(state["calls"], ["verify", "down --remove-orphans --volumes"])
            self.assertEqual(sorted(path.name for path in root.iterdir() if path.name.startswith("run")), ["run-kept"])
            self.assertIn("SEASON_1", (kept / ".env").read_text())

    def test_a_verified_shard_that_reopens_its_writes_is_never_removed_on_the_old_record(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            run = self.production(root)
            state, commands = self.stack(down_fails=True)
            with self.assertRaises(subprocess.CalledProcessError):
                self.run_teardown(root, commands)
            self.assertTrue((root / "logs/teardown-production.json").exists())
            state.update(verifies=False, down_fails=False)
            state["calls"].clear()
            with self.assertRaisesRegex(ValueError, "does not verify; nothing was removed"):
                self.run_teardown(root, commands)
            self.assertEqual(state["calls"], ["verify"])
            state.update(daemon=False)
            state["calls"].clear()
            with self.assertRaises(subprocess.CalledProcessError):
                self.run_teardown(root, commands)
            self.assertEqual(state["calls"], [])
            self.assertTrue((run / ".env").exists())

    def test_a_record_never_stands_for_another_chain_or_another_backup(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            run = self.production(root)
            record = root / "logs/teardown-production.json"
            state, commands = self.stack(verifies=False)
            state["runs"] = False
            ours = {"project": "realms-production", "chain_id": "PRODUCTION_1", "backup": BACKUP}
            for other in ({**ours, "chain_id": "PRODUCTION_0"}, {**ours, "backup": "/opt/athanor/backups/other"}):
                record.write_text(json.dumps(other))
                with self.assertRaisesRegex(ValueError, "does not run and no teardown of it verified this backup"):
                    self.run_teardown(root, commands)
            self.assertEqual(state["calls"], [])
            self.assertTrue(run.exists())
            record.write_text(json.dumps(ours))
            self.run_teardown(root, commands)
            self.assertFalse(run.exists())

    def test_a_rerun_after_the_run_directory_is_gone_runs_nothing(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            run = self.production(root)
            shutil.rmtree(run)
            calls = []
            self.run_teardown(root, lambda command, **kwargs: calls.append(command))
            self.assertEqual(calls, [])

    def test_dev_teardown_refuses_the_chain_its_box_runs_while_it_is_listed_whatever_the_next_one_is_named(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            run = root / "run"
            run.mkdir()
            (run / "state").write_text("disposable")
            (run / ".env").write_text("SHARD_NAME=realms-dev\nCHAIN_ID=REALMS_BEFORE\n")
            settings = root / "deploy/first"
            settings.mkdir(parents=True)
            (settings / "environments.json").write_text(json.dumps({"dev": target("dev", run)}))
            with patch.object(teardown.shard, "ROOT", root), \
                    patch.object(teardown.shard, "isolated_stack_lock", return_value=nullcontext()), \
                    patch.object(teardown, "LOGS", root / "logs"):
                with listed("REALMS_BEFORE"), \
                        self.assertRaisesRegex(teardown.deploy.DeploymentRefused, "REALMS_BEFORE is open to players"):
                    teardown.teardown(["dev"], lambda stage: None)
                self.assertEqual((run / "state").read_text(), "disposable")
                with listed("REALMS"):
                    for _ in range(2):
                        teardown.teardown(["dev"], lambda stage: None)
            self.assertFalse(run.exists())


class BackupVerifyTest(unittest.TestCase):
    head = {"block_number": 9, "block_hash": "0xa", "new_root": "0xb"}

    def backup(self, root, passed=True, project="realms-production"):
        (root / "restore-test").mkdir(parents=True)
        (root / "capture.json").write_text(json.dumps({"project": project, "chain": {"head": self.head}}))
        (root / "restore-test/result.json").write_text(json.dumps({"project": project, "passed": passed}))
        (root / "SHA256SUMS").write_text(f"{verify_backup.sha256(root / 'capture.json')}  capture.json\n")

    def verify(self, root, live=None, writes=False, accepted=0):
        with patch.object(verify_backup, "node_block", return_value=live or self.head) as read, \
                patch.object(verify_backup, "writes_closed", return_value=not writes), \
                patch.object(verify_backup, "transactions_after", return_value=accepted) as after:
            problems = verify_backup.verify("realms-production", root)
        read.assert_called_once_with("realms-production-madara-1", {"block_number": 9})
        after.assert_called_once_with("realms-production-madara-1", 9)
        return problems

    def test_only_a_restorable_copy_of_the_drained_running_chain_verifies(self):
        cases = {
            "verified": ({}, {}, []),
            "another chain": ({}, {"live": {**self.head, "block_hash": "0xc"}},
                              ["the running chain differs from the copy's head"]),
            "writes open": ({}, {"writes": True}, ["the shard's writes are not shown closed: quiesce it, drain, then capture"]),
            "changed after capture": ({}, {"accepted": 1},
                                      ["1 transactions were accepted after the capture: capture the drained shard again"]),
            "unrestorable": ({"passed": False}, {}, ["its restore test did not pass"]),
            "another shard": ({"project": "realms-dev"}, {}, ["the copy is of another shard"]),
        }
        for name, (copy, live, problems) in cases.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                self.backup(root, **copy)
                self.assertEqual(self.verify(root, **live), problems)

    def test_the_closure_message_is_the_proxies_own(self):
        rules = (Path(__file__).with_name("public-rpc.ts")).read_text()
        self.assertIn(f'WRITES_CLOSED_MESSAGE = "{verify_backup.WRITES_CLOSED_MESSAGE}"', rules)
        self.assertIn(f'WRITES_CLOSED_FILE = "/config/{verify_backup.WRITES_CLOSED_FILE}"', rules)

    def test_a_changed_file_fails_its_checksum(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            self.backup(root)
            (root / "capture.json").write_text((root / "capture.json").read_text().replace("0xa", "0xa "))
            self.assertIn("capture.json does not match its checksum", self.verify(root))

    def test_every_block_after_the_capture_is_counted_in_batches(self):
        batches = []
        def answer(container, requests):
            batches.append([request["params"][0]["block_number"] for request in requests])
            return [{"result": 1 if request["params"][0]["block_number"] == 160 else 0} for request in requests]
        with patch.object(verify_backup, "node_rpc", return_value=259), \
                patch.object(verify_backup, "node_batch", side_effect=answer):
            self.assertEqual(verify_backup.transactions_after("realms-production-madara-1", 9), 1)
        self.assertEqual([batch[0] for batch in batches], [10, 110, 210])
        self.assertEqual(batches[-1][-1], 259)
        self.assertEqual(sum(len(batch) for batch in batches), 250)

    def test_quiesce_closes_writes_through_the_proxy_and_reopen_lifts_it(self):
        with tempfile.TemporaryDirectory() as temporary:
            config = Path(temporary)
            refused = json.dumps({"error": {"code": -32010, "message": verify_backup.WRITES_CLOSED_MESSAGE}})
            judged = json.dumps({"error": {"code": -32601, "message": "RPC method is not public"}})
            def proxy(arguments, check=True):
                if arguments[0] == "inspect":
                    return subprocess.CompletedProcess(arguments, 0, "true\n", "")
                closed = (config / "writes-closed").exists()
                return subprocess.CompletedProcess(arguments, 0, refused if closed else judged, "")
            with patch.object(verify_backup, "volume_path", return_value=config) as volume, \
                    patch.object(verify_backup, "docker", side_effect=proxy) as docker:
                self.assertEqual(verify_backup.quiesce("realms-production"),
                                 {"project": "realms-production", "writes": "closed", "reads": "open"})
                self.assertTrue(verify_backup.writes_closed("realms-production"))
                self.assertEqual(verify_backup.quiesce("realms-production")["writes"], "closed")
                self.assertEqual(verify_backup.reopen("realms-production"),
                                 {"project": "realms-production", "writes": "open"})
            volume.assert_called_with("realms-production_public-config")
            probes = [call.args[0] for call in docker.call_args_list if call.args[0][0] == "exec"]
            self.assertEqual(probes[-1][:3], ["exec", "realms-production-madara-1", "curl"])
            self.assertEqual(probes[-1][-1], "http://rpc:8080/")
            self.assertFalse([call for call in docker.call_args_list if call.args[0][0] in ("stop", "run")])

    def test_quiesce_refuses_a_proxy_without_the_switch_and_leaves_writes_open(self):
        with tempfile.TemporaryDirectory() as temporary:
            config = Path(temporary)
            old = json.dumps({"error": {"code": -32010, "message": "Transaction refused"}})
            answer = subprocess.CompletedProcess([], 0, old, "")
            with patch.object(verify_backup, "volume_path", return_value=config), \
                    patch.object(verify_backup, "docker", return_value=answer) as docker:
                with self.assertRaisesRegex(RuntimeError, "predates the write switch"):
                    verify_backup.quiesce("realms-production")
            self.assertFalse((config / "writes-closed").exists())
            self.assertFalse([call for call in docker.call_args_list if call.args[0][0] in ("stop", "run")])

    def test_a_marker_without_a_refusing_rpc_is_not_a_closure(self):
        with tempfile.TemporaryDirectory() as temporary:
            config = Path(temporary)
            (config / "writes-closed").write_text("closed\n")
            judged = json.dumps({"error": {"code": -32601, "message": "RPC method is not public"}})
            for answer in (judged, ""):
                with self.subTest(answer=answer), patch.object(verify_backup, "volume_path", return_value=config), \
                        patch.object(verify_backup, "docker", return_value=subprocess.CompletedProcess([], 0, answer, "")):
                    self.assertFalse(verify_backup.writes_closed("realms-production"))

    def test_a_proxy_without_the_switch_does_not_refuse_writes(self):
        old = json.dumps({"error": {"code": -32010, "message": "Transaction refused"}})
        for answer in (old, "", "not json"):
            with self.subTest(answer=answer), patch.object(
                    verify_backup, "docker", return_value=subprocess.CompletedProcess([], 0, answer, "")):
                self.assertFalse(verify_backup.proxy_refuses_writes("realms-production"))


class BackupBytecodeTest(unittest.TestCase):
    """Root runs backup.py from a deploy checkout; the unprivileged deploy later removes that checkout."""

    def test_running_backup_writes_no_bytecode_into_its_checkout(self):
        shard_directory = Path(__file__).resolve().parents[3] / "deploy/shard"
        with tempfile.TemporaryDirectory() as temporary:
            checkout = Path(temporary)
            for name in ("backup.py", "offsite.py", "stack_lock.py"):
                shutil.copy(shard_directory / name, checkout / name)
            environment = {key: value for key, value in os.environ.items() if key != "PYTHONDONTWRITEBYTECODE"}
            subprocess.run([sys.executable, str(checkout / "backup.py")], env=environment, capture_output=True)
            self.assertEqual(sorted(path.name for path in checkout.iterdir()), ["backup.py", "offsite.py", "stack_lock.py"])


spec_backup = importlib.util.spec_from_file_location("shard_backup", Path(__file__).resolve().parents[3] / "deploy/shard/backup.py")
verify_backup = importlib.util.module_from_spec(spec_backup)
spec_backup.loader.exec_module(verify_backup)

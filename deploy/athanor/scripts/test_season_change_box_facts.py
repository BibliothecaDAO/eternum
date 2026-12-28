import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

SOURCE = Path(__file__).resolve().parents[2] / "first/season-change/box-facts.py"
spec = importlib.util.spec_from_file_location("box_facts", SOURCE)
box_facts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(box_facts)


class BoxFactsTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.run_directory, self.backup, self.logs = self.root / "production", self.root / "season-1-final", self.root / "logs"
        self.logs.mkdir()
        self.containers, self.head, self.makes = [], 0, 1
        self.enterContext(patch.object(box_facts, "LOGS", self.logs))
        self.enterContext(patch.object(box_facts, "COSIGNER_CONFIG", str(self.root / "cosigner.json")))
        self.token = self.root / "operator-token"
        self.token.write_text("secret\n")
        self.enterContext(patch.object(box_facts, "OPERATOR_TOKEN", str(self.token)))
        self.units = [self.root / f"shard-backup.{kind}" for kind in ("service", "timer")]
        self.enterContext(patch.object(box_facts, "BACKUP_UNITS", [str(unit) for unit in self.units]))
        self.succeeded = self.root / "succeeded"
        self.enterContext(patch.object(box_facts, "BACKUP_SUCCEEDED", str(self.succeeded)))
        self.webhook = self.root / "discord-webhook"
        self.enterContext(patch.object(box_facts, "ALERTS_WEBHOOK", str(self.webhook)))
        self.checked = self.root / "alerts-checked"
        self.enterContext(patch.object(box_facts, "ALERTS_CHECKED", str(self.checked)))
        self.enterContext(patch.object(box_facts, "BACKUPS", self.root))
        self.checkout = self.root / "eternum"
        self.enterContext(patch.object(box_facts, "CHECKOUT", self.checkout))
        self.timer_active = False
        self.enterContext(patch.object(box_facts, "volume_file", lambda *parts: str(self.root / "-".join(parts))))
        self.enterContext(patch.object(box_facts.shutil, "disk_usage", return_value=type("Usage", (), {"free": 42 * 10**9})))
        self.enterContext(patch.object(box_facts.time, "sleep"))
        self.enterContext(patch.object(box_facts, "block_number", side_effect=self.block_number))
        self.enterContext(patch.object(box_facts, "as_root", side_effect=self.as_root))

    def as_root(self, *command):
        if command[:2] == ("docker", "exec"):
            runs = command[2] in self.containers
            return subprocess.CompletedProcess(command, 0 if runs else 1, '{"id": 1, "result": 41}' if runs else "", "")
        if command[0] == "docker":
            asked = command[-1].removeprefix("name=")
            return subprocess.CompletedProcess(command, 0, "id\n" if asked in self.containers else "", "")
        if command[0] == "systemctl":
            return subprocess.CompletedProcess(command, 0 if self.timer_active else 3, "", "")
        return subprocess.run(command, capture_output=True, text=True)

    def block_number(self, port):
        self.assertEqual(port, "18080")
        self.head += self.makes
        return self.head

    def shard(self, name, chain):
        directory = self.root / name
        (directory / "data").mkdir(parents=True)
        (directory / ".env").write_text(f"SHARD_NAME=realms-{name}\nCHAIN_ID={chain}\nRPC_PORT=18080\n")
        self.containers.append(f"realms-{name}-madara-1")
        return directory

    def write(self, path, value):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value))

    def facts(self):
        found = box_facts.facts(self.run_directory, self.backup)
        self.assertEqual(found.pop("freeGigabytes"), 42)
        self.assertGreaterEqual(found.pop("availableMemoryGigabytes"), 0)
        return found

    def test_a_running_shard_before_the_change(self):
        self.shard("production", "SEASON_1")
        (self.run_directory / "data/initialized.json").write_text("{}")
        self.write(self.root / "cosigner.json", {"requestToken": "secret", "shards": [{"chainId": "0x1", "rpcUrl": "x"}]})
        self.assertEqual(self.facts(), {
            "chain": "SEASON_1", "initialized": True, "writesClosed": False, "head": 41, "osCopyHead": None, "copyTaken": False, "copyChain": None,
            "copyRuns": False, "copyEquals": False, "removedAfter": [], "originalKept": False, "cosignerChains": ["0x1"], "checkoutChanges": [],
            "missing": [], "backupUnits": None, "backupTimerActive": False, "backedUpSinceInstalled": False,
            "alertsWebhook": False, "alertsTimerActive": False, "alertsChecked": False,
            "operatorTokenHash": hashlib.sha256(b"secret").hexdigest()})

    def test_the_backup_s_two_files_are_read_together_and_neither_alone(self):
        self.units[0].write_text("service\n")
        self.assertIsNone(self.facts()["backupUnits"])
        self.units[1].write_text("timer\n")
        self.timer_active = True
        found = self.facts()
        self.assertEqual((found["backupUnits"], found["backupTimerActive"]), (hashlib.sha256(b"service\ntimer\n").hexdigest(), True))

    def test_the_copy_of_the_first_blocks_counts_for_the_running_chain_and_only_once_finished(self):
        self.shard("production", "REALMS")
        (self.root / "os-check-REALMS").mkdir()
        self.write(self.root / "os-check-SEASON_1/capture.json", {"chain": {"head": {"block_number": 7}}})
        self.write(self.root / "os-check-SEASON_1/restore-test/result.json", {"passed": True})
        self.assertIsNone(self.facts()["osCopyHead"])
        self.write(self.root / "os-check-REALMS/capture.json", {"chain": {"head": {"block_number": 8000}}})
        self.assertIsNone(self.facts()["osCopyHead"])
        self.write(self.root / "os-check-REALMS/restore-test/result.json", {"passed": True})
        self.assertEqual(self.facts()["osCopyHead"], 8000)

    def test_a_node_that_does_not_answer_has_no_latest_block(self):
        self.shard("production", "REALMS")
        self.containers.clear()
        self.assertIsNone(self.facts()["head"])

    def test_a_copy_that_restores_but_was_not_sent_is_not_taken(self):
        self.write(self.backup / "restore-test/result.json", {"passed": True})
        self.assertFalse(self.facts()["copyTaken"])

    def test_only_a_backup_that_passed_after_the_files_were_installed_counts(self):
        self.units[0].touch()
        self.succeeded.touch()
        for succeeded, installed, counts in ((1, 2, False), (2, 1, True)):
            os.utime(self.succeeded, (succeeded, succeeded))
            os.utime(self.units[0], (installed, installed))
            self.assertIs(self.facts()["backedUpSinceInstalled"], counts)

    def test_the_alarm_s_channel_is_there_once_its_file_is(self):
        self.webhook.touch()
        self.assertIs(self.facts()["alertsWebhook"], True)

    def test_the_alarm_s_check_counts_for_two_minutes(self):
        self.checked.touch()
        now = box_facts.time.time()
        for age, counts in ((60, True), (180, False)):
            os.utime(self.checked, (now - age, now - age))
            self.assertIs(self.facts()["alertsChecked"], counts)

    def test_what_a_later_step_reads_on_the_box_is_missed_before_the_change(self):
        self.token.unlink()
        found = self.facts()
        self.assertEqual((found["missing"], found["operatorTokenHash"]), ([str(self.token), str(self.root / "cosigner.json")], None))

    def test_the_original_is_removed_only_once_its_teardown_finished(self):
        copy = self.shard("production-beside", "SEASON_1")
        self.write(self.root / "taken-season-1-final/taken.json", {"backup": str(self.backup)})
        self.write(copy / "compared.json", {"backup": str(self.backup)})
        self.write(self.logs / "teardown-production.json", {"backup": str(self.backup)})
        self.write(self.logs / "teardown-OLDER.json", {"backup": "/opt/athanor/backups/other"})
        found = self.facts()
        self.assertEqual(found["removedAfter"], [])
        self.assertEqual((found["chain"], found["copyTaken"], found["copyChain"], found["copyRuns"], found["copyEquals"]),
                         (None, True, "SEASON_1", True, True))
        self.write(self.logs / "teardown-SEASON_1.json", {"backup": str(self.backup)})
        self.assertEqual(self.facts()["removedAfter"], ["SEASON_1"])

    def test_a_copy_that_answers_but_makes_no_block_does_not_run(self):
        self.shard("production-beside", "SEASON_1")
        self.assertTrue(self.facts()["copyRuns"])
        self.makes = 0
        self.assertFalse(self.facts()["copyRuns"])

    def test_a_changed_file_of_the_box_s_checkout_is_named_and_a_new_one_is_not(self):
        def git(*arguments):
            subprocess.run(["git", "-C", str(self.checkout), "-c", "user.name=t", "-c", "user.email=t@example.invalid", *arguments],
                           check=True, capture_output=True)
        self.checkout.mkdir()
        git("init")
        (self.checkout / "backup.py").write_text("old\n")
        git("add", "backup.py")
        git("-c", "core.hooksPath=/dev/null", "commit", "-m", "first")
        (self.checkout / "built.js").write_text("made on the box\n")
        self.assertEqual(self.facts()["checkoutChanges"], [])
        (self.checkout / "backup.py").write_text("newer\n")
        self.assertEqual(self.facts()["checkoutChanges"], ["backup.py"])
        git("add", "backup.py")
        self.assertEqual(self.facts()["checkoutChanges"], ["backup.py"])
        git("checkout", "HEAD", "--", "backup.py")
        self.assertEqual(self.facts()["checkoutChanges"], [])

    def test_the_original_s_kept_data_is_seen(self):
        self.shard("production-kept", "SEASON_1")
        self.assertTrue(self.facts()["originalKept"])

    def test_closed_writes_and_a_stopped_copy_are_seen(self):
        self.shard("production", "SEASON_1")
        self.shard("production-beside", "SEASON_1")
        self.containers.remove("realms-production-beside-madara-1")
        (self.root / "realms-production-public-config-writes-closed").write_text("closed\n")
        found = self.facts()
        self.assertEqual((found["writesClosed"], found["copyRuns"], found["copyChain"]), (True, False, "SEASON_1"))


if __name__ == "__main__":
    unittest.main()

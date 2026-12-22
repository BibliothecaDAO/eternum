from pathlib import Path
import json
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "deploy/shard"))
import backup
import repair_node_copy as repair

PROJECT, HASH, ROOT = "shard", "0xabc", "0xdef"
HEADER = HASH[2:].zfill(64) + ROOT[2:].zfill(64)


class RepairTest(unittest.TestCase):
    """Prove and place on real files; Docker and the database edit are faked, the node by its answers and its log."""

    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.files = self.root / "_data"
        (self.files / "db").mkdir(parents=True)
        (self.files / "db/CURRENT").write_text("torn")
        self.running, self.head, self.kills = "", 7, 0
        self.root_found, self.opens_after_a_kill = ROOT, True
        self.enterContext(patch.object(backup, "docker", self.docker))
        self.enterContext(patch.object(repair, "limited", self.limited))
        self.enterContext(patch.object(repair, "SECONDS_TO_A_BLOCK", 0.05))
        self.enterContext(patch.object(repair.time, "sleep"))

    def limited(self, _memory, command):
        if command[0] == "cp":
            return subprocess.run(command, check=True, stdout=subprocess.PIPE, text=True).stdout
        (Path(command[-2]) / "db/CURRENT").write_text("repaired")
        return json.dumps({"confirmed": 6, "header": HEADER})

    def docker(self, arguments, check=True):
        if arguments[0] == "kill":
            self.kills += 1
        answer = {"ps": self.running, "volume": str(self.files), "logs": self.log(), "exec": self.answer(arguments),
                  "inspect": "[]" if ".Config.Cmd" in str(arguments) else "image"}.get(arguments[0], "")
        return SimpleNamespace(stdout=answer, stderr="", returncode=0)

    def log(self):
        return f"block_number=6 expected_root={ROOT} actual_root={self.root_found} match=true"

    def answer(self, arguments):
        if arguments[0] != "exec" or (self.kills and not self.opens_after_a_kill):
            return ""
        if "starknet_blockNumber" in arguments[-2]:
            self.head += 1
            return json.dumps({"result": self.head})
        return json.dumps({"result": {"block_number": 6, "block_hash": HASH, "new_root": ROOT}})

    def prove(self):
        return repair.prove(PROJECT, self.root / "data", "/lib")

    def current(self, files):
        return (files / "db/CURRENT").read_text()

    def test_a_proven_copy_takes_the_place_of_the_chain_which_is_kept_beside_it(self):
        proof = self.prove()
        self.assertEqual((proof["last_confirmed"]["block_number"], len(proof["seconds_to_a_new_block"])), (6, 4))
        self.assertEqual((self.kills, self.current(self.files)), (3, "torn"))
        kept = Path(repair.place(PROJECT)["set_aside"])
        self.assertEqual((self.current(self.files), self.current(kept)), ("repaired", "torn"))

    def test_a_placing_stopped_between_its_two_moves_is_finished_by_the_next_run(self):
        self.prove()
        self.files.rename(self.root / "kept")
        repair.place(PROJECT)
        self.assertEqual((self.current(self.files), self.current(self.root / "kept")), ("repaired", "torn"))

    def test_a_chain_a_container_runs_on_is_neither_copied_nor_replaced(self):
        self.prove()
        self.running = "node"
        for command in (self.prove, lambda: repair.place(PROJECT)):
            with self.assertRaisesRegex(repair.RepairRefused, "stop the node first"):
                command()
        self.assertEqual(self.current(self.files), "torn")

    def test_a_chain_that_ran_since_the_proof_is_not_replaced(self):
        self.prove()
        (self.files / "db/000001.log").write_text("a new block")
        with self.assertRaisesRegex(repair.RepairRefused, "changed since"):
            repair.place(PROJECT)
        self.assertEqual(self.current(self.files), "torn")

    def test_a_copy_the_node_does_not_vouch_for_is_never_placed(self):
        for fault, reason in (({"root_found": "0x1"}, "did not confirm the state root"),
                              ({"opens_after_a_kill": False}, "made no block after")):
            with self.subTest(reason):
                self.root_found, self.opens_after_a_kill, self.kills = ROOT, True, 0
                self.prove()
                self.kills = 0
                for name, value in fault.items():
                    setattr(self, name, value)
                with self.assertRaisesRegex(repair.RepairRefused, reason):
                    self.prove()
                with self.assertRaisesRegex(repair.RepairRefused, "run prove first"):
                    repair.place(PROJECT)

    def test_a_block_the_volume_does_not_hold_is_refused(self):
        with patch.object(sys.modules[__name__], "HEADER", "0" * 128), \
                self.assertRaisesRegex(repair.RepairRefused, "not the one the volume holds"):
            self.prove()


class HeadTest(unittest.TestCase):
    def test_the_last_confirmed_block_is_read_from_the_nodes_own_head(self):
        for head, confirmed in ((b"\x01\xfc\xee\xdb\x03\x00", 252909), (b"\x00\x07", 7), (b"\x01\xfb\x6f\x02", 622)):
            self.assertEqual(repair.confirmed_block(head), confirmed)

    def test_a_block_number_is_written_as_the_node_reads_it(self):
        for number in (0, 250, 251, 65535, 65536, 252909):
            self.assertEqual(repair.decode(repair.encode(number)), number)
        self.assertEqual(repair.encode(252909), b"\xfc\xed\xdb\x03\x00")


if __name__ == "__main__":
    unittest.main()

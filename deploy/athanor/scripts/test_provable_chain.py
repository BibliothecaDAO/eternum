import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

FOLDER = Path(__file__).resolve().parents[2] / "first/season-change"
spec = importlib.util.spec_from_file_location("provable_chain", FOLDER / "provable-chain.py")
provable_chain = importlib.util.module_from_spec(spec)
spec.loader.exec_module(provable_chain)
SETTINGS = json.loads((FOLDER / "provable.json").read_text())
CHAIN = "0x5245414c4d53"


def transaction(price="0x0", **changed):
    bounds = {kind: {"max_amount": "0x9", "max_price_per_unit": "0x0"} for kind in ("l1_gas", "l1_data_gas")}
    return {"transaction_hash": "0x7", "tip": "0x0", "paymaster_data": [], "account_deployment_data": [],
            "resource_bounds": {**bounds, "l2_gas": {"max_amount": "0x9", "max_price_per_unit": price}}, **changed}


class ProvableChainTest(unittest.TestCase):
    def setUp(self):
        self.run_directory = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (self.run_directory / "data").mkdir()
        (self.run_directory / ".env").write_text("SHARD_NAME=realms-production\n")
        self.config("".join(f'{key}: "{value}"\n' for key, value in SETTINGS["config"].items()))
        self.flags, self.chain = [*SETTINGS["flags"], "--rpc-external"], CHAIN
        self.blocks = [self.block() for _ in range(120)]
        self.enterContext(patch.object(provable_chain, "docker", side_effect=self.docker))

    def config(self, text):
        (self.run_directory / "data/chain-config.yaml").write_text(text)

    def block(self, *transactions, version="0.14.2"):
        return {"starknet_version": version, "transactions": list(transactions)}

    def docker(self, *arguments, asked=None):
        self.assertIn("realms-production-madara-1", arguments)
        if arguments[0] == "inspect":
            return json.dumps(self.flags)
        answers = {"starknet_chainId": lambda _: self.chain, "starknet_blockNumber": lambda _: len(self.blocks) - 1,
                   "starknet_getBlockWithTxs": lambda params: self.blocks[params[0]["block_number"]]}
        return json.dumps([{"id": call["id"], "result": answers[call["method"]](call["params"])} for call in reversed(json.loads(asked))])

    def faults(self):
        return provable_chain.faults(self.run_directory, CHAIN, SETTINGS)[0]

    def test_a_chain_with_the_proven_values_and_no_price_passes(self):
        self.blocks[3] = self.block(transaction(), transaction())
        self.assertEqual(self.faults(), [])

    def test_a_transaction_that_could_never_be_proven_is_named_with_its_block(self):
        for changed, fault in (({"price": "0x1"}, "signs a gas price"), ({"tip": "0x1"}, "signs a tip"),
                               ({"paymaster_data": ["0x1"]}, "carries paymaster_data"), ({"resource_bounds": None}, "signs no resource bounds")):
            self.blocks[119] = self.block(transaction(), transaction(**changed))
            self.assertEqual(self.faults(), [f"block 119: 0x7 {fault}"])

    def test_another_chain_flag_setting_or_protocol_is_named(self):
        self.chain = "0x1"
        self.flags.remove("--no-charge-fee")
        self.config('native_fee_token_address: "0x5"\n')
        self.blocks[0], self.blocks[60] = self.block(transaction()), self.block(version="0.15.0")
        expected = SETTINGS["config"]
        self.assertEqual(self.faults(), [
            f"the node serves chain 0x1, not {CHAIN}", "the node runs without --no-charge-fee",
            f"native_fee_token_address is 0x5, not {expected['native_fee_token_address']}",
            f"parent_fee_token_address is None, not {expected['parent_fee_token_address']}",
            "latest_protocol_version is None, not 0.14.2", "block 0 holds transactions", "block 60 is of protocol 0.15.0"])


if __name__ == "__main__":
    unittest.main()

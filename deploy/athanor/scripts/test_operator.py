from pathlib import Path
import os
import tempfile
import unittest
from unittest.mock import patch
import importlib.util
import shard
import operator_token
import catch_up_castles
import record_blitz_roster
import open_blitz_season
import replace_key

spec = importlib.util.spec_from_file_location("shard_operator", Path(__file__).with_name("operator-command.py"))
operator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(operator)


class OperatorCredentialTest(unittest.TestCase):
    def test_the_protected_file_supplies_only_the_child_environment_never_arguments(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "staging").mkdir()
            token = root / "staging/operator-token"
            token.write_text("fixture-credential\n")
            token.chmod(0o600)
            with patch.object(operator_token, "OPERATOR_TOKEN_FILE", token), patch.object(operator.os, "execve") as execute:
                operator.run("deploy", ["staging", "/srv/shard"])
                self.assertNotIn("OPERATOR_TOKEN_FILE", operator_token.operator_environment())
            _, arguments, environment = execute.call_args.args
            self.assertNotIn("fixture-credential", " ".join(arguments))
            self.assertEqual(arguments[-2:], ["staging", "/srv/shard"])
            self.assertEqual(environment["OPERATOR_TOKEN"], "fixture-credential")

    def test_group_readable_foreign_owned_and_symlinked_tokens_are_refused(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "operator-token"
            path.write_text("fixture-credential")
            path.chmod(0o640)
            with self.assertRaisesRegex(ValueError, "0600"):
                shard.read_protected_text(path)
            path.chmod(0o600)
            with patch.object(shard.os, "geteuid", return_value=os.geteuid() + 1), self.assertRaises(ValueError):
                shard.read_protected_text(path)
            link = path.with_name("link")
            link.symlink_to(path)
            with self.assertRaises(ValueError):
                shard.read_protected_text(link)

    def test_a_command_cannot_escape_the_allowed_script_list(self):
        with self.assertRaises(ValueError):
            operator.run("../other", ["/srv/shard"])


def load_init():
    init_spec = importlib.util.spec_from_file_location("shard_init", shard.ROOT / "deploy/shard/init.py")
    init = importlib.util.module_from_spec(init_spec)
    init_spec.loader.exec_module(init)
    return init


class CatchUpCastlesTest(unittest.TestCase):
    def test_only_an_environment_and_one_game_id_reach_the_credential(self):
        for arguments in ([], ["dev"], ["staging", "3"], ["dev", "0"], ["dev", "-3"], ["dev", "03"], ["dev", "3", "5"]):
            with self.subTest(arguments=arguments), patch.object(operator, "operator_environment") as credential, \
                    patch.object(operator.os, "execve") as execute:
                with self.assertRaisesRegex(ValueError, "catch-up-castles takes dev or production and one game id"):
                    operator.run("catch-up-castles", arguments)
                credential.assert_not_called()
                execute.assert_not_called()

    def test_the_shards_own_init_image_runs_the_action_for_one_game(self):
        self.assertEqual(catch_up_castles.catch_up_command(Path("/opt/athanor/runs/dev"), 3), [
            *shard.DOCKER, "compose", "--project-directory", "/opt/athanor/runs/dev", "run", "--rm", "--no-deps",
            "init", "catch-up-castles", "3"])

    def test_init_runs_the_deployer_on_its_own_files_and_never_puts_the_key_in_arguments(self):
        init = load_init()
        environment = {"HERALD_URL": "http://herald:3003", "NATIVE_WORLD_MANIFEST": "/data/native-world.json",
                       "RPC_URL": shard.PRIVATE_NODE_RPC_URL,
                       "DEPLOYER_PRIVATE_KEY": "0x2"}
        self.assertEqual(init.catch_up_castles_command(environment, 5), [
            "bun", "config/deployer/clean/cli/deploy-world.ts", "--catch-up-castles", "http://herald:3003",
            "--manifest", "/data/native-world.json", "--rpc-url", shard.PRIVATE_NODE_RPC_URL, "--game-id", "5"])
        self.assertEqual(init.game_id_of(["3"]), 3)
        for arguments in ([], ["0"], ["03"], ["3", "5"], ["x"]):
            with self.subTest(arguments=arguments), self.assertRaisesRegex(ValueError, "one game id"):
                init.game_id_of(arguments)


class RecordBlitzRosterTest(unittest.TestCase):
    def test_only_an_environment_one_game_id_and_account_addresses_reach_the_credential(self):
        for arguments in ([], ["dev"], ["dev", "3"], ["staging", "3", "0x1"], ["dev", "0", "0x1"], ["dev", "3", "name"],
                          ["dev", "3", "0x1", "0x2;id"]):
            with self.subTest(arguments=arguments), patch.object(operator, "operator_environment") as credential, \
                    patch.object(operator.os, "execve") as execute:
                with self.assertRaisesRegex(ValueError, "record-blitz-roster takes dev or production"):
                    operator.run("record-blitz-roster", arguments)
                credential.assert_not_called()
                execute.assert_not_called()

    def test_the_shards_own_init_image_records_the_roster(self):
        self.assertEqual(record_blitz_roster.record_command(Path("/opt/athanor/runs/dev"), 3, ["0x1", "0x2"]), [
            *shard.DOCKER, "compose", "--project-directory", "/opt/athanor/runs/dev", "run", "--rm", "--no-deps",
            "init", "record-blitz-roster", "3", "0x1", "0x2"])

    def test_init_records_on_the_node_and_never_puts_the_key_in_arguments(self):
        environment = {"NATIVE_WORLD_MANIFEST": "/data/native-world.json", "RPC_URL": shard.PRIVATE_NODE_RPC_URL,
                       "DEPLOYER_PRIVATE_KEY": "0x2"}
        self.assertEqual(load_init().record_blitz_roster_command(environment, 5, ["0x1", "0x2"]), [
            "bun", "config/deployer/clean/cli/deploy-world.ts", "--record-blitz-roster", "0x1,0x2",
            "--manifest", "/data/native-world.json", "--rpc-url", shard.PRIVATE_NODE_RPC_URL, "--game-id", "5"])


class OpenBlitzSeasonTest(unittest.TestCase):
    def test_only_an_environment_and_one_game_id_reach_the_credential(self):
        for arguments in ([], ["dev"], ["staging", "3"], ["dev", "0"], ["dev", "3", "4"], ["dev", "3;id"]):
            with self.subTest(arguments=arguments), patch.object(operator, "operator_environment") as credential, \
                    patch.object(operator.os, "execve") as execute:
                with self.assertRaisesRegex(ValueError, "open-blitz-season takes dev or production"):
                    operator.run("open-blitz-season", arguments)
                credential.assert_not_called()
                execute.assert_not_called()

    def test_the_shards_own_init_image_opens_the_season(self):
        self.assertEqual(open_blitz_season.open_command(Path("/opt/athanor/runs/dev"), 3), [
            *shard.DOCKER, "compose", "--project-directory", "/opt/athanor/runs/dev", "run", "--rm", "--no-deps",
            "init", "open-blitz-season", "3"])

    def test_init_opens_it_on_the_node_and_never_puts_the_key_in_arguments(self):
        environment = {"NATIVE_WORLD_MANIFEST": "/data/native-world.json", "RPC_URL": shard.PRIVATE_NODE_RPC_URL,
                       "DEPLOYER_PRIVATE_KEY": "0x2"}
        self.assertEqual(load_init().open_blitz_season_command(environment, 5), [
            "bun", "config/deployer/clean/cli/deploy-world.ts", "--open-blitz-season", "true",
            "--manifest", "/data/native-world.json", "--rpc-url", shard.PRIVATE_NODE_RPC_URL, "--game-id", "5"])


class ReplaceKeyTest(unittest.TestCase):
    def test_only_an_environment_a_role_and_one_public_key_reach_the_credential(self):
        for arguments in ([], ["dev"], ["staging", "guardian"], ["dev", "launcher"], ["dev", "guardian", "key"],
                          ["dev", "randomness", "0x1", "0x2"]):
            with self.subTest(arguments=arguments), patch.object(operator, "operator_environment") as credential, \
                    patch.object(operator.os, "execve") as execute:
                with self.assertRaisesRegex(ValueError, "replace-key takes dev or production"):
                    operator.run("replace-key", arguments)
                credential.assert_not_called()
                execute.assert_not_called()

    def run_command(self, arguments):
        directory, inputs = Path("/opt/athanor/runs/dev"), {"public_herald_url": "https://herald.example"}
        steps = []
        with patch.object(replace_key.deploy, "environment_target", return_value={"runDirectory": str(directory)}), \
                patch.object(replace_key.deploy, "load_inputs", return_value=inputs), \
                patch.object(replace_key.shard, "run_identity", return_value={"chain_id": "REALMS_DEV"}), \
                patch.object(replace_key.shard, "isolated_stack_lock"), \
                patch.object(replace_key.subprocess, "run", side_effect=lambda command, **_: steps.append(command)), \
                patch.object(replace_key.deploy, "run_compose", side_effect=lambda _, *command: steps.append(command)), \
                patch.object(replace_key.deploy, "replace_herald", side_effect=lambda _: steps.append("herald")), \
                patch.object(replace_key, "wait_for_identity", side_effect=steps.append):
            self.assertEqual(replace_key.run(arguments), 0)
        return steps

    def test_a_report_restarts_nothing_and_a_replacement_restarts_the_rpc_then_herald(self):
        init = [*shard.DOCKER, "compose", "--project-directory", "/opt/athanor/runs/dev", "run", "--rm", "--no-deps",
                "init", "replace-key", "randomness"]
        self.assertEqual(self.run_command(["dev", "randomness"]), [init])
        self.assertEqual(self.run_command(["dev", "randomness", "0xbad"]), [
            [*init, "0xbad"], ("up", "-d", "--no-deps", "--force-recreate", "rpc"), "herald",
            {"public_herald_url": "https://herald.example", "chain_id": "REALMS_DEV"}])

    def test_init_gives_the_published_guardian_and_never_a_private_key(self):
        self.assertEqual(load_init().replace_key_command("0x600d", "guardian", "0xbad"), [
            "bun", "deploy/athanor/scripts/replace-key.ts", "/data", "guardian", "0x600d", "0xbad"])

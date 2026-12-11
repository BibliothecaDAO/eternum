from pathlib import Path
import os
import tempfile
import unittest
from unittest.mock import patch
import importlib.util
import shard
import operator_token
import catch_up_castles
import serve_herald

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
                       "RPC_URL": shard.PRIVATE_NODE_RPC_URL, "GAMEPLAY_CONTRACTS_PATH": "/data/gameplay-contracts.json",
                       "DEPLOYER_PRIVATE_KEY": "0x2"}
        self.assertEqual(init.catch_up_castles_command(environment, 5), [
            "bun", "config/deployer/clean/cli/deploy-world.ts", "--catch-up-castles", "http://herald:3003",
            "--manifest", "/data/native-world.json", "--rpc-url", shard.PRIVATE_NODE_RPC_URL, "--game-id", "5",
            "--identity", "/data/gameplay-contracts.json"])
        self.assertEqual(init.game_id_of(["3"]), 3)
        for arguments in ([], ["0"], ["03"], ["3", "5"], ["x"]):
            with self.subTest(arguments=arguments), self.assertRaisesRegex(ValueError, "one game id"):
                init.game_id_of(arguments)


class ServeHeraldTest(unittest.TestCase):
    def test_only_a_deployment_environment_and_a_herald_are_accepted(self):
        for arguments in ([], ["production"], ["staging", "rs"], ["production", "go"], ["production", "rs", "now"]):
            with self.subTest(arguments=arguments), patch.object(operator, "operator_environment") as credential:
                with self.assertRaisesRegex(ValueError, "serve-herald takes a deployment environment and ts or rs"):
                    operator.run("serve-herald", arguments)
                credential.assert_not_called()

    def serve(self, directory, herald, published, compose_obeys=True):
        def port(command, **_):
            if published[command[-2]] is None:
                raise serve_herald.subprocess.CalledProcessError(1, command)
            return f"127.0.0.1:{published[command[-2]]}\n"

        def act(command, **_):
            if "stop" in command:
                published.update({"herald": None, "herald-rs": None})
            elif "up" in command and compose_obeys:
                ports = serve_herald.deploy.served_herald_ports(directory)
                published.update({"herald": ports["HERALD_PORT"], "herald-rs": ports["HERALD_RS_PORT"]})

        target = {"environment": "production", "runDirectory": str(directory)}
        with (
            patch.object(serve_herald.deploy, "environment_target", return_value=target),
            patch.object(serve_herald.shard, "isolated_stack_lock"),
            patch.object(serve_herald.deploy, "load_inputs", return_value={"public_herald_url": "https://herald.test"}),
            patch.object(serve_herald.subprocess, "check_output", side_effect=port),
            patch.object(serve_herald, "service_json", return_value={"success": True}) as health,
            patch.object(serve_herald.subprocess, "run", side_effect=act) as run,
        ):
            serve_herald.run(["production", herald])
        self.assertEqual(health.call_args.args[0], "https://herald.test/health")
        return [call.args[0][len(serve_herald.deploy.compose(directory)):] for call in run.call_args_list]

    def test_the_switch_moves_the_public_port_and_a_second_run_changes_nothing(self):
        switched = [["stop", "herald", "herald-rs"], ["up", "-d", "--no-deps", "herald", "herald-rs"]]
        published = {"herald": "8081", "herald-rs": "8082"}
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory / ".env").write_text("SHARD_NAME=realms-production\nCHAIN_ID=REALMS\n")
            self.assertEqual(self.serve(directory, "ts", published), [])
            self.assertEqual(self.serve(directory, "rs", published), switched)
            self.assertEqual(published, {"herald": "8082", "herald-rs": "8081"})
            self.assertEqual((directory / ".env").read_text(),
                             "SHARD_NAME=realms-production\nCHAIN_ID=REALMS\nHERALD_PORT=8082\nHERALD_RS_PORT=8081\n")
            self.assertEqual(self.serve(directory, "rs", published), [])
            self.assertEqual(self.serve(directory, "ts", published), switched)
            self.assertEqual(published, {"herald": "8081", "herald-rs": "8082"})

    def test_a_switch_stopped_halfway_is_finished_by_the_next_run(self):
        published = {"herald": None, "herald-rs": None}
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory / ".env").write_text("HERALD_PORT=8082\nHERALD_RS_PORT=8081\n")
            self.assertEqual(self.serve(directory, "rs", published),
                             [["stop", "herald", "herald-rs"], ["up", "-d", "--no-deps", "herald", "herald-rs"]])
            self.assertEqual(published, {"herald": "8082", "herald-rs": "8081"})

    def test_a_herald_left_on_the_standby_port_stops_the_switch(self):
        published = {"herald": "8081", "herald-rs": "8082"}
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory / ".env").write_text("HERALD_PORT=8081\nHERALD_RS_PORT=8082\n")
            with self.assertRaisesRegex(RuntimeError, "herald-rs does not publish port 8081"):
                self.serve(directory, "rs", published, compose_obeys=False)

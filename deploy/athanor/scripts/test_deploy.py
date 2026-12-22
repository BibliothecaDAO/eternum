import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from contextlib import nullcontext

import deploy


def shipped(release_id=1, family=1, logic=None, migration="0x0", games="0x1", schema="0xs"):
    return {"family": family, "releaseId": release_id, "schema": schema, "migrationClassHash": migration,
            "classes": {"games": games, "logic": logic or {"Season": "0x2", "Map": "0x3"}, "account": "0x4", "verifier": "0x5"}}


def release(*releases):
    return {"commit": "abc", "releases": list(releases) or [shipped()]}


def deployed():
    manifest = {"native": {"activeSchema": "0xs", "gamesClassHash": "0x01", "verifierClassHash": "0x5",
                           "releases": frontier_line({"1": "0xs"}),
                           "current": {"1": {"releaseId": 1, "migrationClassHash": "0x0", "logic": {"Season": "0x2", "Map": "0x3"}}}},
                "shard": {"accountClassHash": "0x4"}}
    return manifest


class DeployTest(unittest.TestCase):
    def test_prepare_materializes_the_key_before_the_rpc_file_bind_is_created(self):
        with (
            patch.object(deploy.subprocess, "run") as run,
            patch.object(deploy.subprocess, "check_output", return_value="0"),
            patch.object(deploy, "running", return_value=[]),
            patch.object(deploy, "wait_for_identity"),
        ):
            deploy.start(Path("/unused"), {"public_herald_url": "https://herald.test"})
        commands = [call.args[0] for call in run.call_args_list]
        self.assertEqual(commands[0][-4:], ["run", "--rm", "--no-deps", "prepare"][-5:])
        self.assertEqual(commands[1][-5:], ["up", "-d", "--remove-orphans", "herald", "metrics"])

    def test_a_shard_running_its_release_has_no_differences(self):
        self.assertEqual(deploy.release_differences(release(), deployed()), [])

    def test_every_difference_from_the_release_is_named(self):
        manifest = deployed()
        current = manifest["native"]["current"]["1"]
        current["logic"].update(Map="0x9", Troops="0x7")
        current["migrationClassHash"] = "0x6"
        manifest["native"]["gamesClassHash"] = "0x8"
        differences = deploy.release_differences(release(), manifest)
        self.assertEqual(differences, [
            "Map class 0x9, release has 0x3",
            "Troops class 0x7, release has None",
            "migration class 0x6, release has 0x0",
            "Games class 0x8, release has 0x1",
        ])

    def test_the_package_environment_carries_the_deployment_inputs(self):
        inputs = {"shard_name": "realms-staging-d", "chain_id": "REALMS_STAGING_D", "player_capacity": 96, "block_time": "2s",
                  "guardian_url": "https://staging.test/api/guardian",
                  "public_rpc_url": "https://rpc.staging.test/rpc/v0_10_2",
                  "public_herald_url": "https://herald.staging.test", "l2_gas_bound": "0x47868c00",
                  "launcher_public_key": "0xa1", "relay_public_key": "0xa2"}
        rendered = deploy.render_environment(inputs, "SHARD_INIT_IMAGE=ghcr.io/x@sha256:1\n")
        self.assertIn("SHARD_INIT_IMAGE=ghcr.io/x@sha256:1\n", rendered)
        self.assertIn("BLOCK_TIME=2s\n", rendered)
        self.assertIn("LAUNCHER_PUBLIC_KEY=0xa1\nRELAY_PUBLIC_KEY=0xa2\n", rendered)
        dev = deploy.render_environment({**inputs, "block_time": "1s"}, "")
        self.assertIn("BLOCK_TIME=1s\n", dev)
        without = {key: value for key, value in inputs.items() if key != "block_time"}
        with self.assertRaises(KeyError):
            deploy.render_environment(without, "")
        self.assertIn("CHAIN_ID=REALMS_STAGING_D\n", rendered)
        self.assertNotIn("NODE_MEMORY", rendered)
        self.assertNotIn("HERALD_MEMORY", rendered)


class InputsTest(unittest.TestCase):
    INPUTS = {**{key: 1 for key in deploy.INPUTS}, "guardian_url": "https://identity.test/api/guardian"}

    def test_only_committed_unchanged_inputs_deploy(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)

            def git(*command):
                subprocess.run(["git", *command], cwd=root, check=True, capture_output=True)

            git("init", "-q")
            environments = root / "deploy/release"
            environments.mkdir(parents=True)
            table = root / "deploy/first/environments.json"
            table.parent.mkdir(parents=True)
            table.write_text(json.dumps({"dev": {"environment": "dev", "origin": "https://identity.test"}}))
            inputs = environments / "dev.json"
            with patch.object(deploy.shard, "ROOT", root), patch.object(deploy, "ENVIRONMENTS", environments):
                with self.assertRaisesRegex(ValueError, "deploy/release/dev.json is not committed"):
                    deploy.load_inputs("dev")
                inputs.write_text(json.dumps({key: value for key, value in self.INPUTS.items() if key != "guardian_url"}))
                with self.assertRaisesRegex(ValueError, "is not committed"):
                    deploy.load_inputs("dev")
                git("add", "deploy/release/dev.json")
                git("-c", "user.name=ci", "-c", "user.email=ci@example.test", "commit", "-q", "-m", "staging inputs")
                self.assertEqual(deploy.load_inputs("dev"), self.INPUTS)
                inputs.write_text(json.dumps({**self.INPUTS, "player_capacity": 9}))
                with self.assertRaisesRegex(ValueError, "is not committed"):
                    deploy.load_inputs("dev")


class EnrolmentTest(unittest.TestCase):
    def test_initialization_requires_the_wrapper_supplied_credential(self):
        with patch.dict(deploy.os.environ, {}, clear=True):
            with self.assertRaisesRegex(ValueError, "protected operator"):
                deploy.check_operator_approval()
        with patch.dict(deploy.os.environ, {"OPERATOR_TOKEN": "test-token"}):
            deploy.check_operator_approval()

    def test_sudo_does_not_forward_environment(self):
        preserved = [flag for flag in deploy.compose(Path("/srv/shard")) if flag.startswith("--preserve-env=")]
        self.assertEqual(preserved, [])



class ActivationTest(unittest.TestCase):
    def test_matching_facts_pass_with_extra_files(self):
        for mismatch in (False, True):
            with self.subTest(mismatch=mismatch), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                data = root / "data"
                data.mkdir()
                manifest = deployed()
                if mismatch:
                    manifest["native"]["gamesClassHash"] = "0x99"
                (data / "native-world.json").write_text(json.dumps(manifest))
                (data / "initialized.json").write_text("{}")
                (data / "obsolete-result.json").write_text('{"passed":false}')
                with (
                    patch.object(deploy, "deployment_target", return_value=deploy.environment_target("dev")),
                    patch.object(deploy, "load_inputs", return_value={"guardian_url": "https://id.test/api/guardian"}),
                    patch.object(deploy, "deployment_revision"),
                    patch.object(deploy.shard, "isolated_stack_lock", return_value=nullcontext()),
                    patch.object(deploy.shard, "build_images", return_value={**release(), "images": {"init": "sha256:1"}}),
                    patch.object(deploy, "restart_unfinished"),
                    patch.object(deploy, "service_json", return_value={"shard": None}),
                    patch.object(deploy, "render_environment", return_value=""),
                    patch.object(deploy, "check_operator_approval"),
                    patch.object(deploy, "refuse_unrecorded_storage"),
                    patch.object(deploy, "refuse_unrecorded_release"),
                    patch.object(deploy, "refuse_unregistrable_release"),
                    patch.object(deploy, "move_history"),
                    patch.object(deploy, "start"),
                    patch.object(deploy, "publish_releases"),
                ):
                    self.assertEqual(deploy.main("test", root), int(mismatch))
                self.assertEqual((data / "obsolete-result.json").read_text(), '{"passed":false}')



STORAGE_CHECK = ["--entrypoint", "bun", "sha256:1", "contracts/l3/world-native/scripts/stored-layouts.ts", "--recorded",
                 deploy.environment_target("dev")["chainName"]]


class ReleasePreflightTest(unittest.TestCase):
    def deploy_with_preflight(self, preflight_code, running_herald=(), unchecked_block=None, storage_code=0,
                              recorded=1):
        commands = []

        def compose(command, **_options):
            commands.append(command)
            if command[-1] == "preflight" and preflight_code:
                raise subprocess.CalledProcessError(preflight_code, command)
            if "--recorded" in command and storage_code:
                raise subprocess.CalledProcessError(storage_code, command)

        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            data = root / "data"
            data.mkdir()
            (data / "native-world.json").write_text(json.dumps(deployed()))
            (data / "initialized.json").write_text("{}")
            if unchecked_block:
                (data / deploy.shard.FIRST_UNCHECKED_BLOCK).write_text(unchecked_block)
            with (
                patch.object(deploy, "deployment_target", return_value=deploy.environment_target("dev")),
                patch.object(deploy, "load_inputs", return_value={"guardian_url": "https://id.test/api/guardian"}),
                patch.object(deploy, "deployment_revision"),
                patch.object(deploy.shard, "isolated_stack_lock", return_value=nullcontext()),
                patch.object(deploy.shard, "build_images", return_value={**release(), "images": {"init": "sha256:1"}}),
                patch.object(deploy, "restart_unfinished") as self.restart,
                patch.object(deploy, "service_json", return_value={"shard": None}),
                patch.object(deploy, "render_environment", return_value=""),
                patch.object(deploy, "check_operator_approval"),
                patch.object(deploy.subprocess, "run", side_effect=compose),
                patch.object(deploy.subprocess, "check_output", return_value="0"),
                patch.object(deploy, "running", side_effect=lambda _, service: list(running_herald) if service == "herald" else []),
                patch.object(deploy, "wait_for_identity"),
                patch.object(deploy, "publish_releases"),
                patch.object(deploy, "node_on_another_image", return_value=None),
                patch.object(deploy, "recorded_release", return_value=recorded),
                patch.object(deploy, "recorded_schemas", return_value=["0xs"]),
            ):
                try:
                    return deploy.main("test", root), commands, None
                except deploy.DeploymentRefused as refusal:
                    return None, commands, refusal

    def test_storage_the_chain_has_no_record_of_is_refused_before_anything_changes(self):
        code, commands, refusal = self.deploy_with_preflight(0, storage_code=1)
        self.assertIsNone(code)
        self.assertIn("contracts/l3/stored-layouts/REALMS_DEV_2.json does not record the storage this commit ships", str(refusal))
        self.assertEqual([command[-6:] for command in commands], [STORAGE_CHECK])
        self.restart.assert_not_called()

    def test_a_chain_whose_record_lags_or_drifts_is_refused_before_anything_is_registered(self):
        for recorded in (None, 0, 2):
            with self.subTest(recorded=recorded):
                code, commands, refusal = self.deploy_with_preflight(0, recorded=recorded)
                self.assertIsNone(code)
                self.assertIn("has registered releases up to 1 and this deploy leaves it at 1, but "
                              f"contracts/l3/stored-layouts/REALMS_DEV_2.json records {recorded}", str(refusal))
                self.assertEqual([command[-6:] for command in commands], [STORAGE_CHECK])
                self.restart.assert_not_called()

    def test_the_record_names_what_the_deploy_leaves_registered_before_it_runs(self):
        with tempfile.TemporaryDirectory() as temporary:
            data = Path(temporary)
            pair = release(shipped(50), shipped(51, family=2))

            def refused(recorded, schemas=("0xs",)):
                with patch.object(deploy, "recorded_release", return_value=recorded), \
                        patch.object(deploy, "recorded_schemas", return_value=list(schemas)):
                    try:
                        deploy.refuse_unrecorded_release("REALMS_DEV", data, pair)
                    except deploy.DeploymentRefused as refusal:
                        return str(refusal)
                return None

            self.assertIsNone(refused(51))
            self.assertIn("--registered REALMS_DEV 51", refused(None))
            (data / "native-world.json").write_text(json.dumps({"native": {"releases": {"48": {}, "49": {}}}}))
            self.assertIsNone(refused(51))
            self.assertIn("records 49", refused(49))
            self.assertIn("records 52", refused(52))
            (data / "native-world.json").write_text(json.dumps({"native": {"releases": {"49": {}, "50": {}, "51": {}}}}))
            self.assertIsNone(refused(51))
            self.assertIn("This deploy brings schema 0xs, which contracts/l3/stored-layouts/REALMS_DEV.json does not list",
                          refused(51, schemas=("0xold",)))
            self.assertIn("--registered REALMS_DEV 51", refused(51, schemas=()))

    def test_the_deploy_reads_the_record_the_release_line_writes(self):
        self.assertIsInstance(deploy.recorded_release("REALMS_DEV"), int)
        self.assertTrue(deploy.recorded_schemas("REALMS_DEV"))
        written = json.loads((deploy.shard.ROOT / "contracts/l3/world-native/schema/grown-from.json").read_text())
        self.assertEqual(deploy.grown_from(), written)

    def test_a_release_the_deployer_refuses_leaves_every_service_running(self):
        code, commands, refusal = self.deploy_with_preflight(1)
        self.assertIsNone(code)
        self.assertIn("No service was stopped", str(refusal))
        self.assertEqual(commands[0][-6:], STORAGE_CHECK)
        self.assertEqual([command[-5:] for command in commands[1:]], [["run", "--rm", "--no-deps", "init", "preflight"]])

    def test_a_first_deployment_leaves_the_release_to_the_initializer(self):
        with (
            tempfile.TemporaryDirectory() as directory,
            patch.object(deploy.subprocess, "run") as run,
            patch.object(deploy.subprocess, "check_output", return_value="0"),
            patch.object(deploy, "running", return_value=[]),
            patch.object(deploy, "wait_for_identity"),
        ):
            deploy.start(Path(directory), {})
        self.assertNotIn("release", [call.args[0][-1] for call in run.call_args_list])

    def test_a_new_node_image_on_production_is_preceded_by_a_proven_copy_sent_off_the_box_and_on_dev_by_none(self):
        steps = []
        with (
            tempfile.TemporaryDirectory() as temporary,
            patch.object(deploy, "node_on_another_image", side_effect=["0123456789abcdef", None]),
            patch.object(deploy.shard, "run_identity", return_value={"project": "realms-production", "chain_id": "REALMS"}),
            patch.object(deploy.subprocess, "run", side_effect=lambda command, **_: steps.append(command)),
        ):
            root = Path(temporary)
            deploy.keep_a_copy_the_running_node_opens({"environment": "dev"}, root)
            deploy.keep_a_copy_the_running_node_opens({"environment": "production"}, root)
            deploy.keep_a_copy_the_running_node_opens({"environment": "production"}, root)
        backup = str(deploy.shard.ROOT / "deploy/shard/backup.py")
        copy = "/backup/realms-production-before-node-0123456789ab"
        self.assertEqual([step[:2] for step in steps], [["sudo", "-n"], ["sudo", "-n"]])
        self.assertEqual([step[3:] for step in steps], [
            [backup, "keep", "realms-production", str(root / "data"), copy],
            [backup, "send", copy, "/etc/shard-backup/bucket.json", "/etc/shard-backup/owner.pub"],
        ])

    def test_the_copy_for_the_running_node_is_sent_with_the_bucket_and_key_the_hourly_backup_uses(self):
        unit = (deploy.shard.ROOT / "deploy/athanor/host/shard-backup.service").read_text()
        hourly = next(line for line in unit.splitlines() if line.startswith("ExecStart=")).split()
        self.assertEqual(hourly[-2:], [str(deploy.OFFSITE_BUCKET), str(deploy.OWNER_KEY)])

    def test_the_node_on_another_image_stops_and_leaves_no_compiled_class_before_the_new_one_starts(self):
        with (
            tempfile.TemporaryDirectory() as directory,
            patch.object(deploy.subprocess, "run") as run,
            patch.object(deploy.subprocess, "check_output", return_value="0"),
            patch.object(deploy, "running", return_value=[]),
            patch.object(deploy, "wait_for_identity"),
            patch.object(deploy, "node_on_another_image", return_value="0123456789abcdef"),
        ):
            (Path(directory) / "data").mkdir()
            (Path(directory) / "data/initialized.json").write_text("{}")
            deploy.start(Path(directory), {})
        steps = [call.args[0][call.args[0].index("--project-directory") + 2:] for call in run.call_args_list]
        release = steps.index(["run", "--rm", "--no-deps", "init", "release"])
        stop = steps.index(["stop", "madara"])
        clear = steps.index(["run", "--rm", "--no-deps", "--entrypoint", "rm", "madara", "-rf", "/data/native_classes"])
        services = steps.index(["up", "-d", "--remove-orphans"])
        self.assertLess(release, stop)
        self.assertLess(stop, clear)
        self.assertLess(clear, services)

    def test_the_node_is_on_another_image_only_while_its_container_holds_another_image_than_the_checkout_pins(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.assertIsNone(deploy.node_on_another_image(root))
            (root / ".env").write_text("")
            for image, older in ((deploy.pinned_node_image(), None), ("ghcr.io/madara-alliance/madara@sha256:old", "c1")):
                answers = {"ps": "c1\n", "inspect": image}
                with self.subTest(image=image), patch.object(
                        deploy.subprocess, "check_output",
                        side_effect=lambda command, **_: answers["inspect" if "inspect" in command else "ps"]):
                    self.assertEqual(deploy.node_on_another_image(root), older)
        self.assertRegex(deploy.pinned_node_image(), r"^ghcr\.io/madara-alliance/madara@sha256:[0-9a-f]{64}$")

    def test_an_accepted_release_is_checked_before_the_services_start(self):
        code, commands, refusal = self.deploy_with_preflight(0)
        self.assertIsNone(refusal)
        self.assertEqual(code, 0)
        self.assertEqual(commands[1][-5:], ["run", "--rm", "--no-deps", "init", "preflight"])
        self.assertEqual(commands[2][-4:], ["run", "--rm", "--no-deps", "prepare"])
        release = [command[-5:] for command in commands].index(["run", "--rm", "--no-deps", "init", "release"])
        services = [command[-3:] for command in commands].index(["up", "-d", "--remove-orphans"])
        self.assertLess(release, services)

    def test_a_block_that_cannot_be_proven_fails_the_deploy_after_its_services_started(self):
        code, commands, refusal = self.deploy_with_preflight(0, unchecked_block="42")
        self.assertIsNone(code)
        self.assertIn("The services run, but the blocks from 42 did not pass the proof check", str(refusal))
        self.assertIn(["up", "-d", "--remove-orphans"], [command[-3:] for command in commands])

    def test_the_history_is_moved_while_the_running_herald_serves(self):
        _, commands, refusal = self.deploy_with_preflight(0, running_herald=["4f5e"])
        self.assertIsNone(refusal)
        self.assertEqual(commands[2][-4:], ["run", "--rm", "--no-deps", "history"])
        self.assertEqual(commands[3][-4:], ["run", "--rm", "--no-deps", "prepare"])


class RestartUnfinishedTest(unittest.TestCase):
    def probe(self, *, recorded="0x54455354", differences=("initialization is incomplete",),
              proof=False, empty=False, manifest="valid", refused=None, listed=None):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            if not empty:
                data = root / "data"
                data.mkdir()
                (data / "marker").write_text("keep")
                if manifest != "missing":
                    content = json.dumps({"shard": {"chainId": recorded}}) if manifest == "valid" else "{"
                    (data / "native-world.json").write_text(content)
                if proof:
                    (data / "obsolete-result.json").write_text('{"passed":true}')
            inputs = {"chain_id": "TEST", "guardian_url": "https://id.test/api/guardian"}
            stages = []
            with (
                patch.object(deploy, "unfinished_differences", return_value=list(differences)),
                patch.object(deploy, "service_json", return_value={"shard": listed}),
                patch.object(deploy.subprocess, "run") as run,
            ):
                if refused:
                    with self.assertRaisesRegex(Exception, refused):
                        deploy.restart_unfinished(root, inputs, release(), stages.append)
                else:
                    deploy.restart_unfinished(root, inputs, release(), stages.append)
                deleted = stages == ["restart unfinished shard"]
                if deleted:
                    self.assertEqual(run.call_args.args[0][-2:], ["down", "--volumes"])
                    self.assertFalse((root / "data").exists())
                else:
                    run.assert_not_called()
                    if not empty:
                        self.assertEqual((root / "data/marker").read_text(), "keep")
                return deleted

    def test_deletion_probes(self):
        cases = [
            (1, {}, True),
            (2, {"proof": True, "differences": ["Games class differs"], "refused": "cannot be reinitialized"}, False),
            (3, {"recorded": "0x999", "proof": True, "refused": "chain 0x999, configured chain is 0x54455354"}, False),
            (4, {"recorded": "0x999", "refused": "chain 0x999"}, False),
            (5, {"listed": {"chainId": "0x999"}}, True),
            (6, {"listed": {"chainId": "0x054455354"}, "refused": "TEST is open to players"}, False),
        ]
        for case, options, deleted in cases:
            with self.subTest(case=case):
                self.assertEqual(self.probe(**options), deleted)

    def test_missing_or_unreadable_identity_never_deletes(self):
        for manifest in ("missing", "invalid"):
            with self.subTest(manifest=manifest):
                self.assertFalse(self.probe(manifest=manifest, refused="no readable chain"))

    def test_a_compatible_shard_continues_in_place(self):
        self.assertFalse(self.probe(differences=[]))

    def test_fresh_directory_has_nothing_to_delete(self):
        self.assertFalse(self.probe(empty=True))

    def test_unreadable_native_manifest_never_deletes(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "marker").touch()
            with patch.object(Path, "read_text", side_effect=PermissionError()):
                with self.assertRaisesRegex(deploy.DeploymentRefused, "no readable chain"):
                    deploy.restart_unfinished(root, {"chain_id": "TEST"}, {}, lambda _: None)
            self.assertTrue((root / "marker").exists())

    def test_wrong_directory_refuses_before_inputs_build_or_status_reads(self):
        with patch.object(deploy, "load_inputs") as inputs, patch.object(deploy.shard, "build_images") as build:
            with self.assertRaisesRegex(deploy.DeploymentRefused, "Run directory must be"):
                deploy.main("dev", Path("/wrong"))
            inputs.assert_not_called()
            build.assert_not_called()

    def test_the_saved_identity_is_compared_before_start(self):
        with tempfile.TemporaryDirectory() as temporary:
            data = Path(temporary)
            inputs = {'chain_id': 'TEST', 'guardian_url': 'https://identity.test/api/guardian',
                      'l2_gas_bound': '0x10'}
            manifest = deployed()
            manifest['shard'].update(chainId='0x54455354', guardianPublicKey='0x7')
            for name in ('host-keys.json', 'host-accounts.json', 'vrf-key.json', 'chain-config.yaml'):
                (data / name).write_text('{}')
            (data / 'native-world.json').write_text(json.dumps(manifest))
            (data / 'initialized.json').write_text('{}')
            (data / 'init-configuration.json').write_text(json.dumps({
                'shard': 'test', 'chain_id': 'TEST', 'guardian_url': inputs['guardian_url'], 'l2_gas_bound': '0x10'}))
            self.assertEqual(deploy.unfinished_differences(data, inputs, release()), [])
            manifest['shard']['chainId'] = '0x99'
            (data / 'native-world.json').write_text(json.dumps(manifest))
            self.assertIn('chain identity differs', deploy.unfinished_differences(data, inputs, release()))
            (data / 'host-keys.json').unlink()
            self.assertEqual(deploy.unfinished_differences(data, inputs, release()), ['initialization is incomplete'])

    def test_the_next_release_continues_the_shard_and_any_other_change_does_not(self):
        with tempfile.TemporaryDirectory() as temporary:
            data = Path(temporary)
            inputs = {'chain_id': 'TEST', 'guardian_url': 'https://identity.test/api/guardian',
                      'l2_gas_bound': '0x10'}
            manifest = deployed()
            manifest['shard'].update(chainId='0x54455354', guardianPublicKey='0x7')
            for name in ('host-keys.json', 'host-accounts.json', 'vrf-key.json', 'chain-config.yaml'):
                (data / name).write_text('{}')
            (data / 'native-world.json').write_text(json.dumps(manifest))
            (data / 'initialized.json').write_text('{}')
            (data / 'init-configuration.json').write_text(json.dumps({
                'shard': 'test', 'chain_id': 'TEST', 'guardian_url': inputs['guardian_url'], 'l2_gas_bound': '0x10'}))

            def blitz(release_id, **changes):
                return shipped(release_id, family=2, **changes)

            changed = {'logic': {'Season': '0x22', 'Map': '0x3'}, 'migration': '0x23'}
            differences = lambda *releases: deploy.unfinished_differences(data, inputs, release(*releases))
            self.assertEqual(differences(shipped(2, **changed)), [])
            self.assertEqual(differences(shipped(), blitz(2)), [])
            self.assertEqual(differences(shipped(2, **changed), blitz(3)), [])
            self.assertEqual(differences(shipped(3), blitz(4)), ['releases [3, 4] do not follow release 1'])
            self.assertEqual(differences(shipped(), blitz(3)), ['releases [3] do not follow release 1'])
            self.assertEqual(differences(shipped(**changed), blitz(2)), [
                'Season class 0x2, release has 0x22', 'migration class 0x0, release has 0x23'])
            self.assertEqual(differences(shipped(2, games='0x99')), [])
            self.assertEqual(differences(shipped(games='0x99')), [])
            self.assertEqual(differences(shipped(2, schema='0xother')), [
                'schema 0xs, which release schema 0xother did not grow from'])
            with patch.object(deploy, 'grown_from', return_value=['0xs']):
                self.assertEqual(differences(shipped(2, schema='0xnew'), blitz(3, schema='0xnew')), [])
                self.assertEqual(differences(shipped(schema='0xnew')), ['schema 0xs, release has 0xnew'])
            self.assertEqual(deploy.release_differences(release(shipped(2, **changed), blitz(3)), manifest), [
                'release id 1, release has 2', 'Season class 0x2, release has 0x22',
                'migration class 0x0, release has 0x23', 'family 2 runs no release, release has 3'])

    def test_a_manifest_written_before_blitz_takes_the_next_releases(self):
        manifest = deployed()
        del manifest['native']['current']
        self.assertEqual(deploy.line_differences(release(shipped(2), shipped(3, family=2)), manifest), [])


def frontier_line(schemas):
    return {release: {"schema": schema, "family": 1, "previous": int(release) - 1} for release, schema in schemas.items()}


class Docker:
    """The Herald containers of a box, as the commands the deployer runs leave them."""

    def __init__(self, heralds, described="new", port_held=True, following="takes over"):
        self.heralds, self.described, self.port_held, self.following = dict(heralds), described, port_held, following
        self.commands, self.falls = [], False

    def hand_over(self):
        next(herald for name, herald in self.heralds.items() if name != "next")["left"] = True

    def run(self, command, **_options):
        action = [word for word in command if word not in ("sudo", "-n", "docker", "compose", "--project-directory", "/shard")]
        if action[0] == "logs":
            return subprocess.CompletedProcess(command, 0)
        self.commands.append(" ".join(action))
        if action == ["rm", "--stop", "--force", "herald"]:
            self.heralds.clear()
        elif action[0] == "rm":
            del self.heralds[action[-1]]
            if action[-1] == "next" and self.following == "takes over while it is removed":
                self.hand_over()
        elif "--scale" in action:
            self.heralds["next"] = {"created": "3", "hash": self.described, "restarts": "0" if self.following == "takes over" else "1"}
            if self.following in ("takes over", "takes over, then fails"):
                self.hand_over()
            if self.following == "fails as the one before falls":
                self.falls = True
        elif action[0] == "up":
            self.port_held = True
            if not self.heralds:
                self.heralds["first"] = {"created": "1", "hash": self.described}
        return subprocess.CompletedProcess(command, 0)

    def check_output(self, command, **_options):
        if "logs" in command:
            herald = self.heralds[command[-1]]
            told = herald.get("left") or (herald.get("left before it started again") and "--since" not in command)
            return '{"event":"herald_handed_over"}\n' if told else ""
        if command[-1] == "herald-port":
            return "port\n" if self.port_held else ""
        if "--dry-run" in command:
            [herald] = self.heralds.values()
            steps = ["Running"] if herald["hash"] == self.described else ["Recreate", "Recreated", "Starting", "Started"]
            warning = {"level": "warning", "msg": "Found orphan containers (shard-dropped-1) for this project."}
            return "".join(json.dumps(line) + "\n" for line in
                           [warning, *({"id": "Container shard-herald-1", "text": step} for step in steps)])
        if "inspect" in command:
            herald, field = self.heralds[command[-1]], command[command.index("--format") + 1]
            left = herald.get("left", False)
            return {"{{.Created}}": herald["created"], "{{.State.Status}}": "exited" if left else "running",
                    "{{.State.StartedAt}}": "again" if self.falls and command[-1] != "next" else "once",
                    "{{.RestartCount}}": herald.get("restarts", "0")}[field]
        everyone = "--all" in command
        return "".join(f"{name}\n" for name, herald in self.heralds.items() if everyone or not herald.get("left"))


class HeraldReplacementTest(unittest.TestCase):
    def start(self, docker):
        with (patch.object(deploy.subprocess, "run", side_effect=docker.run),
              patch.object(deploy.subprocess, "check_output", side_effect=docker.check_output),
              patch.object(deploy, "LAST_ANSWERS_SECONDS", 0), patch.object(deploy, "HANDOVER_SECONDS", 0)):
            deploy.start_herald(Path("/shard"))
        return docker

    def test_a_first_start_brings_up_one_herald(self):
        docker = self.start(Docker({}, port_held=False))
        self.assertEqual(list(docker.heralds), ["first"])

    def test_an_unchanged_herald_is_left_running(self):
        docker = self.start(Docker({"old": {"created": "1", "hash": "new"}}))
        self.assertEqual(docker.commands, ["up -d --remove-orphans herald metrics"])

    def test_a_changed_herald_is_replaced_by_one_started_beside_it(self):
        docker = self.start(Docker({"old": {"created": "1", "hash": "before"}}))
        self.assertEqual(docker.commands, ["up -d --no-deps --no-recreate --scale herald=2 herald", "rm --force old",
                                           "up -d --no-deps --no-recreate herald", "up -d --remove-orphans herald metrics"])
        self.assertEqual(list(docker.heralds), ["next"])

    def test_a_herald_that_publishes_the_port_itself_is_stopped_first(self):
        docker = self.start(Docker({"old": {"created": "1", "hash": "before"}}, port_held=False))
        self.assertEqual(docker.commands, ["create herald-port", "rm --stop --force herald",
                                           "up -d --no-deps herald-port herald", "up -d --remove-orphans herald metrics"])

    def test_a_next_herald_that_does_not_take_over_is_removed_and_the_one_before_serves_on(self):
        docker = Docker({"old": {"created": "1", "hash": "before"}}, following="fails")
        with self.assertRaisesRegex(RuntimeError, "the one before was left as it is"):
            self.start(docker)
        self.assertEqual(list(docker.heralds), ["old"])

    def test_a_next_herald_that_fails_after_it_took_over_is_kept_for_docker_to_restart(self):
        docker = self.start(Docker({"old": {"created": "1", "hash": "before"}}, following="takes over, then fails"))
        self.assertEqual(list(docker.heralds), ["next"])

    def test_a_herald_started_again_after_it_handed_over_is_the_one_that_serves(self):
        docker = self.start(Docker({"old": {"created": "1", "hash": "new", "left before it started again": True}}))
        self.assertEqual(list(docker.heralds), ["old"])

    def test_a_herald_that_falls_while_it_is_replaced_gives_way_to_the_next_one(self):
        docker = self.start(Docker({"old": {"created": "1", "hash": "before"}}, following="fails as the one before falls"))
        self.assertEqual(list(docker.heralds), ["next"])

    def test_a_next_herald_that_took_over_while_it_was_removed_leaves_one_started_in_its_place(self):
        docker = self.start(Docker({"old": {"created": "1", "hash": "before"}}, following="takes over while it is removed"))
        self.assertEqual(list(docker.heralds), ["first"])

    def test_a_deploy_cut_short_with_two_heralds_goes_on_from_the_older(self):
        docker = self.start(Docker({"old": {"created": "1", "hash": "before"}, "cut-short": {"created": "2", "hash": "between"}}))
        self.assertEqual(list(docker.heralds), ["next"])

    def test_a_deploy_cut_short_after_the_handover_keeps_the_herald_that_took_over(self):
        docker = self.start(Docker({"old": {"created": "1", "hash": "new", "left": True}, "took-over": {"created": "2", "hash": "new"}}))
        self.assertEqual(list(docker.heralds), ["took-over"])


class PublishReleasesTest(unittest.TestCase):
    """Herald serves the release mapping it read at its start; a release init registered later needs a restart."""

    def publish(self, served, release_id=2, release_schemas=None, active="0xs"):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory / "data").mkdir()
            (directory / "data/native-world.json").write_text(json.dumps({"native": {
                "activeSchema": active, "current": {"1": {"releaseId": release_id}},
                "releases": frontier_line(release_schemas or {"1": "0xs", "2": "0xs"})}}))
            stages = []
            with (
                patch.object(deploy, "service_json", side_effect=[{"releases": frontier_line(value)} for value in served]) as read,
                patch.object(deploy, "wait_for_identity"),
                patch.object(deploy, "replace_herald") as replace,
            ):
                deploy.publish_releases(directory, {"public_herald_url": "https://herald.test/"}, stages.append)
            self.assertEqual(stages, ["publish releases"])
            self.assertEqual(read.call_args.args[0], "https://herald.test/manifest")
            return replace.called

    def test_a_herald_serving_every_release_is_left_running(self):
        both = {"1": "0xs", "2": "0xs"}
        self.assertFalse(self.publish([both, both]))

    def test_a_herald_started_before_the_registration_is_replaced_by_one_that_reads_the_published_manifest(self):
        self.assertTrue(self.publish([{"1": "0xs"}, {"1": "0xs", "2": "0xs"}]))

    def test_a_chain_whose_schema_grew_publishes_its_earlier_releases_on_theirs(self):
        grown = {"1": "0xs", "2": "0xnew"}
        self.assertFalse(self.publish([grown, grown], release_schemas=grown, active="0xnew"))

    def test_a_herald_still_missing_a_release_after_its_restart_stops_the_deployment(self):
        with self.assertRaisesRegex(RuntimeError, r"Herald does not publish releases \[2\]"):
            self.publish([{"1": "0xs"}, {"1": "0xs"}])

    def test_a_fresh_chain_begun_at_a_later_release_publishes_only_the_releases_it_holds(self):
        self.assertFalse(self.publish([{"5": "0xs"}, {"5": "0xs"}], 5, {"5": "0xs"}))

    def test_a_fresh_chain_whose_herald_lacks_its_release_stops_the_deployment(self):
        with self.assertRaisesRegex(RuntimeError, r"Herald does not publish releases \[5\]"):
            self.publish([{}, {}], 5, {"5": "0xs"})

    def test_a_shard_whose_manifest_lacks_its_current_release_stops_the_deployment(self):
        with self.assertRaisesRegex(RuntimeError, r"Herald does not publish releases \[5\]"):
            self.publish([{"4": "0xs"}, {"4": "0xs"}], 5, {"4": "0xs"})


class ChainIdentityTest(unittest.TestCase):
    def test_a_new_chain_takes_its_environments_name_and_a_running_one_keeps_its_own(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            names = {environment: deploy.chain_identity(root, deploy.environment_target(environment))
                     for environment in ("dev", "production")}
            self.assertEqual(names, {"dev": "REALMS_DEV_2", "production": "REALMS"})
            (root / ".env").write_text("SHARD_NAME=realms-dev\nCHAIN_ID=REALMS_OTHER\n")
            self.assertEqual(deploy.chain_identity(root, deploy.environment_target("dev")), "REALMS_OTHER")

    def test_a_chain_open_to_players_is_never_made_again(self):
        inputs = {"guardian_url": "https://id.test/api/guardian"}
        for listed, made in ((None, True), ({"chainId": "0x4445565f31"}, True),
                             ({"chainId": "0x0" + b"REALMS_DEV_2".hex()}, False)):
            with self.subTest(listed=listed), tempfile.TemporaryDirectory() as directory, \
                    patch.object(deploy, "deployment_target", return_value=deploy.environment_target("dev")), \
                    patch.object(deploy, "load_inputs", return_value=dict(inputs)), \
                    patch.object(deploy, "deployment_revision"), \
                    patch.object(deploy.shard, "isolated_stack_lock", return_value=nullcontext()), \
                    patch.object(deploy, "service_json", return_value={"shard": listed}) as read, \
                    patch.object(deploy.shard, "build_images", side_effect=InterruptedError) as build:
                with self.assertRaisesRegex(*((InterruptedError, "") if made else
                                              (deploy.DeploymentRefused, "REALMS_DEV_2 is open to players"))):
                    deploy.main("dev", Path(directory))
                read.assert_called_once_with("https://id.test/api/directory")
                self.assertEqual(build.called, made)

    def test_a_build_refused_for_its_classes_leaves_the_running_shard_as_it_was(self):
        refused = subprocess.CalledProcessError(1, ["docker", "buildx", "build"])
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "data").mkdir()
            manifest = json.dumps({"native": {}, "shard": {"chainId": "0x5245414c4d535f444556"}})
            (root / "data/native-world.json").write_text(manifest)
            with patch.object(deploy, "deployment_target", return_value=deploy.environment_target("dev")), \
                    patch.object(deploy, "load_inputs", return_value={"guardian_url": "https://id.test/api/guardian"}), \
                    patch.object(deploy, "deployment_revision"), \
                    patch.object(deploy, "keep_a_copy_the_running_node_opens"), \
                    patch.object(deploy.shard, "isolated_stack_lock", return_value=nullcontext()), \
                    patch.object(deploy.shard, "build_images", side_effect=refused), \
                    patch.object(deploy.subprocess, "run") as command, \
                    self.assertRaises(subprocess.CalledProcessError):
                deploy.main("dev", root)
            command.assert_not_called()
            self.assertEqual([path.name for path in root.rglob("*")], ["data", "native-world.json"])
            self.assertEqual((root / "data/native-world.json").read_text(), manifest)

    def test_a_listed_chain_restored_without_its_environment_file_is_continued(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "data").mkdir()
            (root / "data/native-world.json").write_text(json.dumps(
                {"native": {}, "shard": {"chainId": "0x" + b"REALMS_DEV_2".hex()}}))
            with patch.object(deploy, "deployment_target", return_value=deploy.environment_target("dev")), \
                    patch.object(deploy, "load_inputs", return_value={"guardian_url": "https://id.test/api/guardian"}), \
                    patch.object(deploy, "deployment_revision"), \
                    patch.object(deploy.shard, "isolated_stack_lock", return_value=nullcontext()), \
                    patch.object(deploy, "service_json", side_effect=AssertionError("directory read")), \
                    patch.object(deploy.shard, "build_images", return_value={**release(), "images": {"init": "sha256:1"}}), \
                    patch.object(deploy, "refuse_unrecorded_storage"), \
                    patch.object(deploy, "refuse_unrecorded_release"), \
                    patch.object(deploy, "unfinished_differences", return_value=[]), \
                    patch.object(deploy, "write_build", side_effect=InterruptedError), \
                    self.assertRaises(InterruptedError):
                deploy.main("dev", root)
            self.assertTrue((root / "data/native-world.json").exists())

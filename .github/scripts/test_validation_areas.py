"""A CI file selects the area that owns it, and a CI file nothing owns is named."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from validation_areas import AREAS, PATH_SCOPED, selected_areas, unowned_ci_files
from check_validation_areas import ran_files, steps


def areas_run_by(*files):
    return {area for area, selected in selected_areas(list(files), False).items() if selected}


class CiFileOwnership(unittest.TestCase):
    def test_a_called_workflow_selects_only_its_own_area(self):
        self.assertEqual(areas_run_by(".github/workflows/test-client.yml"), {"client"})

    def test_a_composite_action_selects_the_areas_whose_workflows_use_it(self):
        self.assertEqual(
            areas_run_by(".github/actions/fetch-cairo-dependencies/action.yml"),
            {"amm", "collectibles", "mmr", "season_pass"},
        )

    def test_static_owned_ci_files_select_no_further_area(self):
        for path in (
            ".github/workflows/validation.yml",
            ".github/scripts/validation_areas.py",
        ):
            with self.subTest(path=path):
                self.assertEqual(areas_run_by(path), set())

    def test_a_package_manifest_still_selects_every_area(self):
        self.assertEqual(areas_run_by("pnpm-lock.yaml"), set(selected_areas([], True)))

    def test_the_install_settings_select_every_area(self):
        self.assertEqual(areas_run_by(".npmrc"), set(selected_areas([], True)))

    def test_committed_contract_schemas_select_all_consuming_areas(self):
        for path in (
            "contracts/l2/ledger/schema/abi.json",
            "contracts/l3/world-native/schema/schema.json",
            "contracts/l3/world-native/schema/bindings.json",
            "contracts/l3/world-native/schema/client.gen.ts",
            "contracts/l3/world-native/schema/balance.gen.ts",
            "contracts/l3/world-native/schema/fixtures/row-set.json",
        ):
            with self.subTest(path=path):
                self.assertEqual(areas_run_by(path), {"client", "herald", "services", "native", "runtime", "docs"})

    def test_launch_migrations_select_every_area_that_reads_the_launch_tests(self):
        for migration in ("0004_season_calendar.sql", "0013_calendar_preset.sql", "future.sql"):
            with self.subTest(migration=migration):
                self.assertEqual(
                    areas_run_by(f"apps/launch-service/migrations/{migration}"),
                    {"client", "services", "native", "runtime"},
                )

    def test_docs_build_runs_when_a_number_it_states_changes(self):
        # The production Blitz price lives here; changing it once broke the docs build unseen.
        self.assertIn("docs", areas_run_by("deploy/first/environments.json"))
        self.assertEqual(areas_run_by("apps/game-docs/docs/pages/blitz/entry.mdx"), {"client", "docs"})

    def test_site_alert_planning_selects_its_client_fixture_and_worker_checks(self):
        self.assertTrue({"client", "services", "herald", "native"}.issubset(areas_run_by("apps/realms/server/deep-site-watch.ts")))
        self.assertTrue({"client", "services", "herald", "native"}.issubset(areas_run_by("apps/realms/server/fixtures/shard-world.ts")))

    def test_the_client_export_and_its_sources_select_the_artifact_regression(self):
        for path in (
            "apps/game/vite.config.ts",
            "apps/game/build/pwa-release.ts",
            "apps/game-docs/docs/pages/frontier/expedition.mdx",
            "apps/game-docs/vite-plugin-llm-txt.mjs",
        ):
            with self.subTest(path=path):
                self.assertIn("docs", areas_run_by(path))
                self.assertIn("client", areas_run_by(path))

    def test_client_publisher_inputs_select_both_deployment_areas(self):
        self.assertEqual(areas_run_by("apps/game/package.json"), {"client", "native", "runtime"})
        self.assertEqual(areas_run_by("deploy/first/publish.test.ts"), {"native", "runtime"})

    def test_the_native_codec_selects_every_area_that_decodes_a_row(self):
        self.assertEqual(areas_run_by("contracts/l3/world-native/codec/decoder.ts"),
                         {"client", "herald", "services", "native", "runtime", "docs"})

    def test_herald_deployment_python_inputs_select_herald(self):
        for path in (
            "deploy/athanor/scripts/directory.py",
            "deploy/athanor/scripts/service_requests.py",
        ):
            with self.subTest(path=path):
                self.assertEqual(areas_run_by(path), {"herald", "native", "runtime"})

    def test_release_inputs_select_every_area_reading_the_preset_tests(self):
        self.assertEqual(areas_run_by("deploy/release/dev.json"), {"client", "herald", "services", "native", "runtime", "docs"})

    def test_landing_with_no_optional_inputs_runs_only_core_areas(self):
        for files in ([], ["README.md"], ["apps/value-relay/src/relay.ts"], ["apps/game/src/shell/blitz.ts"]):
            with self.subTest(files=files):
                selected = selected_areas(files, False, landing=True)
                self.assertEqual({area for area, enabled in selected.items() if enabled}, set(AREAS) - PATH_SCOPED)

    def test_landing_runs_each_optional_job_only_for_its_inputs(self):
        for path, area in (
            ("contracts/l2/ammv2/src/lib.cairo", "amm"),
            ("contracts/l2/season_pass/src/lib.cairo", "season_pass"),
            ("apps/web/src/lib/media-url.ts", "portal"),
            ("packages/db/src/schema.ts", "portal"),
            ("packages/identity/src/index.ts", "portal"),
            (".github/workflows/test-portal.yml", "portal"),
        ):
            with self.subTest(path=path):
                selected = selected_areas([path], False, landing=True)
                self.assertEqual({name for name in PATH_SCOPED if selected[name]}, {area})

    def test_lockfile_and_unknown_pr_base_keep_all_checks(self):
        self.assertTrue(all(selected_areas(["pnpm-lock.yaml"], False, landing=True).values()))
        self.assertTrue(all(selected_areas([], True).values()))

    def test_portal_workflow_is_owned_independently(self):
        self.assertEqual(areas_run_by(".github/workflows/test-portal.yml"), {"portal"})

    def test_a_ci_file_no_area_owns_is_named(self):
        self.assertEqual(
            unowned_ci_files([".github/workflows/new-check.yml", ".github/workflows/test-client.yml", "README.md"]),
            [".github/workflows/new-check.yml"],
        )


class WorkflowCommands(unittest.TestCase):
    def test_a_how_to_play_guide_selects_the_client_area_that_checks_its_link(self):
        for page in (
            "apps/game-docs/docs/pages/index.mdx",
            "apps/game-docs/docs/pages/frontier/index.mdx",
            "apps/game-docs/docs/pages/blitz/index.mdx",
        ):
            with self.subTest(page=page):
                self.assertIn("client", areas_run_by(page))

    def test_a_change_to_a_client_checker_alone_selects_the_client_area(self):
        for path in (
            "scripts/words/check.mjs",
            "scripts/shell-tokens/check.mjs",
            "scripts/hud-sheet/reach.mjs",
            "scripts/icons/build.mjs",
            "scripts/check-forbidden-hosts.mjs",
        ):
            with self.subTest(path=path):
                self.assertIn("client", areas_run_by(path))

    def test_a_pnpm_script_runs_the_files_its_package_names(self):
        scripts = {".": {"words:check": "node --test scripts/words/*.test.mjs && node scripts/words/check.mjs --check"}}
        ran = ran_files(".", "pnpm words:check", lambda directory: scripts.get(directory, {}))
        self.assertIn("scripts/words/check.mjs", ran)
        self.assertIn("scripts/words/check.test.mjs", ran)

    def test_a_step_runs_from_its_working_directory_and_cd(self):
        workflow = """jobs:
  client:
    steps:
      - name: Patch notes
        working-directory: apps/game
        run: node scripts/generate-patch-notes.mjs && git diff --exit-code
      - name: Deploy checks
        run: |
          cd deploy/first
          bun test ./first.test.ts
"""
        ran = set().union(*(ran_files(directory, command) for directory, command in steps(workflow)))
        self.assertEqual(ran, {"apps/game/scripts/generate-patch-notes.mjs", "deploy/first/first.test.ts"})


if __name__ == "__main__":
    unittest.main()

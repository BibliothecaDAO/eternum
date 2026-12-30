import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { CHILD_PROCESS_RULE, childProcessGuardConfigs } from "./child-process-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...childProcessGuardConfigs] });

const rulesHit = async (path, source) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

describe("a main-suite test file does all its work in the worker its budget counts", () => {
  it.each([
    ["node:child_process", 'import { spawnSync } from "node:child_process";'],
    ["child_process", 'import { execFileSync } from "child_process";'],
    ["a loaded child_process", 'it("runs", async () => (await import("node:child_process")).spawnSync("ls"));'],
  ])("refuses %s in the main suite and in a helper its tests import", async (_, source) => {
    expect(await rulesHit("apps/game/src/zz-child-fixture.test.ts", source)).toEqual([CHILD_PROCESS_RULE]);
    expect(await rulesHit("apps/game/build/zz-child-fixture.test.ts", source)).toEqual([CHILD_PROCESS_RULE]);
    expect(await rulesHit("apps/game/src/testing/zz-child-fixture.ts", source)).toEqual([CHILD_PROCESS_RULE]);
    expect(await rulesHit("apps/game/scripts/zz-child-fixture.test.ts", source)).toEqual([CHILD_PROCESS_RULE]);
  });

  it("leaves the asset checks, which run a build or a CLI on their own", async () => {
    expect(
      await rulesHit(
        "apps/game/src/test-isolation/file-boundary.test.ts",
        'import { spawnSync } from "node:child_process";',
      ),
    ).toEqual([]);
    expect(
      await rulesHit("apps/game/scripts/zz-child-fixture.test.mjs", 'import { spawnSync } from "node:child_process";'),
    ).toEqual([]);
  });
});

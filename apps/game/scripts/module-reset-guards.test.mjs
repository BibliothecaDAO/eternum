import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { MODULE_RESET_RULE, moduleResetGuardConfigs } from "./module-reset-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx,mjs}"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...moduleResetGuardConfigs] });

const rulesHit = async (path, source) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

describe("a client test loads its modules before its clock starts", () => {
  it.each([
    ["a test of the client", "apps/game/src/shell/zz-guard-fixture.test.ts"],
    ["a component test", "apps/game/src/ui/zz-guard-fixture.test.tsx"],
    ["a script's test", "apps/game/scripts/zz-guard-fixture.test.mjs"],
    ["a build test", "apps/game/build/zz-guard-fixture.test.ts"],
    ["a test at the app's root", "apps/game/zz-guard-fixture.test.ts"],
  ])("refuses a module reset in %s", async (_, path) => {
    expect(await rulesHit(path, 'it("reads", async () => { vi.resetModules(); await import("./season"); });')).toEqual([
      MODULE_RESET_RULE,
    ]);
  });

  it("lets a test reset its mocks and its stubs, and import what it reads at the top of its file", async () => {
    expect(
      await rulesHit(
        "apps/game/src/shell/zz-guard-fixture.test.ts",
        'import { readSeason } from "./season"; it("reads", () => { vi.resetAllMocks(); vi.unstubAllGlobals(); readSeason(); });',
      ),
    ).toEqual([]);
  });
});

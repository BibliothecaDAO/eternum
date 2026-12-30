import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { LATE_IMPORT_RULE, lateImportGuardConfigs } from "./late-import-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...lateImportGuardConfigs] });

const rulesHit = async (path, source) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

const CLIENT_FILE = "apps/game/src/zz-late-import-fixture.ts";

describe("every module the client loads after start goes through the loader a test file waits for", () => {
  it.each([
    ["an awaited import", 'export const open = async () => (await import("./chunk")).open();'],
    ["an import left running", 'export const start = () => void import("./chunk");'],
    ["an import behind its own arrow", 'export const load = () => import("./chunk");'],
    ["an import passed to another loader", 'export const load = otherLoads.load(() => import("./chunk"));'],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(CLIENT_FILE, source)).toEqual([LATE_IMPORT_RULE]);
  });

  it.each([
    ["lateLoads.load", 'export const open = async () => (await lateLoads.load(() => import("./chunk"))).open();'],
    ["lazyComponent", 'export const Page = lazyComponent(() => import("./chunk"), "Page");'],
    ["a type of a module", 'export type Chunk = typeof import("./chunk");'],
  ])("passes %s", async (_, source) => {
    expect(await rulesHit(CLIENT_FILE, source)).toEqual([]);
  });

  it("leaves the icon renderer's model loader, which no test loads, and holds the files beside it", async () => {
    const source = 'export const load = async () => (await import("./chunk")).open();';
    expect(await rulesHit("apps/game/src/ui/features/debug/kit-lab/render-model.ts", source)).toEqual([]);
    expect(await rulesHit("apps/game/src/ui/features/debug/kit-lab/zz-late-import-fixture.ts", source)).toEqual([
      LATE_IMPORT_RULE,
    ]);
  });

  it("leaves a test's own imports, which its runner waits for", async () => {
    expect(
      await rulesHit("apps/game/src/zz-late-import-fixture.test.ts", 'it("loads", () => import("./chunk"));'),
    ).toEqual([]);
  });
});

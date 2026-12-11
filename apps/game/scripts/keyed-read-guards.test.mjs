import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { keyedReadGuardConfigs } from "./keyed-read-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...keyedReadGuardConfigs] });

const hits = async (path, source) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.filter((message) => message.fatal || message.severity === 2).map((message) => message.message);
};

const REFUSAL = expect.stringMatching(/^One row is read by its key, fold.keyedRow/);

describe("Herald reads one row by its key, never by a find over a whole table", () => {
  it.each([
    [
      "the fold's game rows",
      'export const site = (fold, id) => fold.gameRows("ExpeditionSite", "1").find((row) => row.value.entity_id === id);',
    ],
    [
      "the fold's model rows",
      'export const seal = (fold, account) => fold.modelRows("Seal").find((row) => row.value.account === account);',
    ],
    [
      "a game's rows of a model",
      "export const own = (rows, game, account) => gameRows(rows, game).find((row) => row.account === account);",
    ],
    [
      "a quest's rows",
      'export const aspect = (rowsForGame, home) => rowsForGame("HomeAspect").find(({ value }) => value.home === home);',
    ],
  ])("refuses a find over %s", async (_, source) => {
    expect(await hits("apps/herald/src/zz-guard-fixture.ts", source)).toEqual([REFUSAL]);
  });

  it("lets Herald read a row by its key, scan a table for a whole-table answer, and a test find what it seeded", async () => {
    expect(
      await hits(
        "apps/herald/src/zz-guard-fixture.ts",
        'export const site = (fold, id) => fold.keyedRow("ExpeditionSite", ["1", id]);',
      ),
    ).toEqual([]);
    expect(
      await hits(
        "apps/herald/src/zz-guard-fixture.ts",
        'export const any = (fold) => fold.modelRows("SliceRules").some((row) => row.value.day_unit_seconds !== 0);',
      ),
    ).toEqual([]);
    expect(
      await hits(
        "apps/herald/src/zz-guard-fixture.test.ts",
        'export const site = (fold) => fold.gameRows("ExpeditionSite", "1").find(() => true);',
      ),
    ).toEqual([]);
  });
});

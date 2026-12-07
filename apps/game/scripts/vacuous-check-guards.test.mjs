import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { UNNAMED_THROW_RULE, VACUOUS_CHECK_RULE, vacuousCheckGuardConfigs } from "./vacuous-check-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const TEST_FILE = "apps/game/src/zz-guard-fixture.test.ts";
const guard = new ESLint({
  cwd: REPO,
  overrideConfigFile: true,
  overrideConfig: [
    { files: ["**/*.ts"], languageOptions: { parser: tseslint.parser }, linterOptions: { noInlineConfig: true } },
    ...vacuousCheckGuardConfigs,
  ],
});

const rulesHit = async (source) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, TEST_FILE) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

describe("a check over a list fails when the list is empty", () => {
  it.each([
    ["a for-of loop over a computed list", "for (const tile of tiles()) expect(tile.lit).toBe(true);"],
    ["a forEach over a computed list", "shaders.forEach((glsl) => { expect(glsl).not.toContain('float'); });"],
    ["an every over a computed list", "expect(rows.every((row) => row.ok)).toBe(true);"],
    [
      "a loop over a spread of a computed list",
      "for (const glsl of [...shaders()]) expect(glsl).not.toContain('float');",
    ],
    [
      "a spread of a computed list typed as const",
      "for (const glsl of [...shaders()] as const) expect(glsl).toBe('');",
    ],
    ["an index loop over a computed list", "for (let i = 0; i < shaders.length; i++) expect(shaders[i]).toBeTruthy();"],
    ["a map over a computed list", "shaders.map((glsl) => expect(glsl).not.toContain('float'));"],
    ["a backward index loop", "for (let i = shaders.length - 1; i >= 0; i--) expect(shaders[i]).toBeTruthy();"],
    ["a some that must be false", "expect(meshes.some((mesh) => mesh.glows)).toBe(false);"],
    ["a filter that must be empty", "expect(shaders.filter((glsl) => glsl.includes('float'))).toEqual([]);"],
    ["a filter count that must be 0", "expect(shaders.filter((glsl) => glsl.includes('float')).length).toBe(0);"],
    ["a find that must miss", "expect(shaders.find((glsl) => glsl.includes('float'))).toBeUndefined();"],
    ["a negated find", "expect(shaders.find((glsl) => glsl.includes('float'))).not.toBeDefined();"],
    ["a findIndex that must miss", "expect(shaders.findIndex((glsl) => glsl.includes('float'))).toBe(-1);"],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(source)).toEqual([VACUOUS_CHECK_RULE]);
  });

  it.each([
    ["a loop over nonEmpty", "for (const tile of nonEmpty(tiles())) expect(tile.lit).toBe(true);"],
    ["a loop over a literal list", "for (const size of [1, 2]) expect(scale(size)).toBeGreaterThan(0);"],
    [
      "a loop over a literal table typed as const",
      "for (const [a, b] of [[1, 2]] as const) expect(add(a, b)).toBe(3);",
    ],
    [
      "a loop over a literal table that satisfies a type",
      "for (const [a, b] of [[1, 2]] satisfies [number, number][]) expect(add(a, b)).toBe(3);",
    ],
    ["an index loop to a number", "for (let i = 0; i < 3; i++) expect(scale(i)).toBeGreaterThan(0);"],
    ["an every over nonEmpty", "expect(nonEmpty(rows).every((row) => row.ok)).toBe(true);"],
    ["a loop that checks nothing", "for (const tile of tiles()) total += tile.cost;"],
    ["a some that must be true", "expect(meshes.some((mesh) => mesh.glows)).toBe(true);"],
    ["a filter with a count", "expect(shaders.filter((glsl) => glsl.includes('float'))).toHaveLength(2);"],
    ["a find that must hit", "expect(shaders.find((glsl) => glsl.includes('float'))).toBeDefined();"],
    [
      "a filter that must be empty over nonEmpty",
      "expect(nonEmpty(shaders).filter((glsl) => glsl.includes('float'))).toEqual([]);",
    ],
  ])("lets %s through", async (_, source) => {
    expect(await rulesHit(source)).toEqual([]);
  });
});

describe("a check that the code throws names what it throws", () => {
  it.each([
    ["a bare toThrow", "expect(() => parse('')).toThrow();"],
    ["a bare rejects.toThrow", "await expect(read()).rejects.toThrow();"],
    ["a bare toThrowError", "expect(() => parse('')).toThrowError();"],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(source)).toEqual([UNNAMED_THROW_RULE]);
  });

  it.each([
    ["a message", "expect(() => parse('')).toThrow('empty input');"],
    ["a pattern", "await expect(read()).rejects.toThrow(/head moved/);"],
    ["a class", "expect(() => parse('')).toThrowError(RangeError);"],
    ["no throw at all", "expect(() => parse('1')).not.toThrow();"],
  ])("lets %s through", async (_, source) => {
    expect(await rulesHit(source)).toEqual([]);
  });
});

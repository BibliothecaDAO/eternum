import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { WEB_ELEMENT_RULE, webElementGuardConfigs } from "./web-element-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...webElementGuardConfigs] });

const rulesHit = async (source, path) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

const PLACE = "apps/game/src/launcher/season/zz.tsx";

describe("the launcher and the match draw no web element of their own", () => {
  it.each([
    ["a tag", `export const A = () => <button type="button">Go</button>;`],
    ["an element made by hand", `export const a = document.createElement("div");`],
    ["an element made through React", `export const a = createElement("span", null, "Go");`],
    ["markup written as text", `export const a = (box) => { box.innerHTML = "<b>Go</b>"; };`],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(source, PLACE)).toEqual([WEB_ELEMENT_RULE]);
  });

  it.each([
    ["a component", `export const A = () => <SeasonView open />;`],
    ["a component made without a tag", `export const a = createElement(SeasonView);`],
    ["the canvas a picture is drawn on", `export const a = document.createElement("canvas");`],
  ])("lets %s through", async (_, source) => {
    expect(await rulesHit(source, PLACE)).toEqual([]);
  });

  it.each([
    ["the card company's form", "apps/game/src/shell/shop/stripe-checkout.tsx"],
    ["the page that says the game broke", "apps/game/src/ui/shared/error-boundary.tsx"],
    ["the typing field and the screen readers' layer", "apps/game/src/three/ui/ui-mirror.ts"],
    ["the lab", "apps/game/src/lab/zz.tsx"],
  ])("leaves %s its elements", async (_, path) => {
    expect(await rulesHit(`export const a = document.createElement("form");`, path)).toEqual([]);
  });
});

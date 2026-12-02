import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { classSelectorGuardConfigs } from "./class-selector-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...classSelectorGuardConfigs] });

const rulesHit = async (source, path = "apps/game/src/shell/zz-guard-fixture.test.tsx") => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

describe("a test finds what it checks by role, label or data attribute, never by CSS class", () => {
  it.each([
    ["a class query", `host.querySelector(".ui-row__choose");`],
    ["a tag and class query", "host.querySelectorAll(`button.hud-chip`);"],
    ["a class under an attribute", `host.querySelector('[role="dialog"] .sheet-title');`],
    ["a closest by class", `button.closest(".frontier-bar");`],
    ["a lookup by class name", `document.getElementsByClassName("hud-row");`],
    ["a lookup by a class name held in a variable", `document.getElementsByClassName(name);`],
    ["a class selector held in a constant", `const ROW = ".ui-row__choose";\nhost.querySelector(ROW);`],
    ["a list of class selectors read in turn", `[".season-card__rank"].map((part) => place.querySelector(part));`],
    ["a one-word class selector held in a constant", `const ROW = ".row";\nhost.querySelector(ROW);`],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(source)).toEqual(["class-selector/no-class-in-test"]);
  });

  it.each([
    ["a query in the code it runs in the page", "browser.read(`document.querySelector('.ui-window__foot') !== null`);"],
    ["a click on a class", `browser.run(["click", ".ui-event__open"]);`],
    ["a one-word class in the code it runs in the page", "browser.read(`document.querySelector('.mp') !== null`);"],
    ["a click on a one-word class", `browser.run(["click", ".sheet"]);`],
  ])("refuses, in a playtest step, %s", async (_, source) => {
    expect(await rulesHit(source, "apps/game/scripts/client-playtest/zz-guard-fixture.mjs")).toEqual([
      "class-selector/no-class-in-test",
    ]);
  });

  it.each([
    ["a role and label", `host.querySelector('[role="dialog"][aria-label="Production"]');`],
    ["a data attribute holding a dot", `host.querySelector('[data-tip="v1.2"]');`],
    ["a tag alone", `host.querySelectorAll("button");`],
    ["a file name", `expect(files.filter((file) => file.endsWith(".test.tsx"))).toEqual([]);`],
    ["a style sheet the test writes", `style.textContent = ".pointer-events-none, .sweep-section h2 { color: red; }";`],
  ])("lets %s through", async (_, source) => {
    expect(await rulesHit(source)).toEqual([]);
  });

  it("leaves the client's own code free to style by class", async () => {
    expect(await rulesHit(`host.querySelector(".ui-row");`, "apps/game/src/shell/zz-guard-fixture.tsx")).toEqual([]);
  });
});

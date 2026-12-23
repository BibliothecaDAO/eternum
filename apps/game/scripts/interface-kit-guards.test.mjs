import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import {
  INTERFACE_KIT_RULE,
  interfaceKitGuardConfigs,
  PRESS_ACTS_RULE,
  readSpacingSteps,
} from "./interface-kit-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.ts"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...interfaceKitGuardConfigs] });
const SCREEN = "apps/game/src/shell/zz-screen.ts";
const KIT_IMPORT = `import { row } from "@/three/ui/ui-node";\n`;

const hitsOf = async (source, path = SCREEN) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map(({ ruleId, messageId }) => (ruleId === INTERFACE_KIT_RULE ? messageId : ruleId));
};

describe("a screen of the three.js interface is made of the kit's parts", () => {
  it("refuses a face, a button, a link, a colour, letters, a gap off the scale and a mesh of its own", async () => {
    const drawn = [
      "row([], { paint: face })",
      "row([], { hover: face })",
      "row([name], { element: { tag: 'button', press: go } })",
      "row([name], { element: { tag: href ? 'a' : 'div', href } })",
      "withAlpha(tone.good, 0.5)",
      "text(name, { ...type.label, weight }, tone.ink)",
      "row([], { gap: 7 })",
      "row([], { pad: [8, phone ? 13 : 16, 8, 16] })",
      "new Mesh(plane, look)",
    ];
    expect(await Promise.all(drawn.map((code) => hitsOf(`${KIT_IMPORT}export const a = ${code};`)))).toEqual([
      ["face"],
      ["face"],
      ["press"],
      ["press"],
      ["colour"],
      ["letters"],
      ["room"],
      ["room"],
      ["mesh"],
    ]);
  });

  it("refuses what draws the kit's elements, and leaves a screen their types", async () => {
    const hitsOfImport = (words) => hitsOf(`import ${words} from "@/three/ui/parts/plate";`);
    expect(await hitsOfImport("{ plateOf }")).toEqual(["inside"]);
    expect(await hitsOfImport("type { PlateOptions }")).toEqual([]);
  });

  it("lets a screen lay parts out on the spacing scale, in the look's own roles and tones", async () => {
    const code = `row([kit.button("Go", go), text(name, type.label, tone.ink)], { gap: 8, pad: [0, 12, 4, 12] })`;
    expect(await hitsOf(`${KIT_IMPORT}export const a = ${code};`)).toEqual([]);
  });

  it("leaves the kit, its gallery and what draws no interface alone", async () => {
    const painted = "export const a = row([], { paint: face });";
    expect(await hitsOf(`${KIT_IMPORT}${painted}`, "apps/game/src/three/ui/parts/zz.ts")).toEqual([]);
    expect(await hitsOf(`${KIT_IMPORT}${painted}`, "apps/game/src/lab/three-kit/zz.ts")).toEqual([]);
    expect(await hitsOf("export const a = new Mesh(plane, look);")).toEqual([]);
  });
});

it("reads the spacing scale from its one source, in pixels", () => {
  const steps = readSpacingSteps(`export const SPACING = { px: "1px", 0.5: "0.125rem", 4: "1rem" } as const;`);
  expect([...steps]).toEqual([1, 2, 16]);
});

it("refuses a press that does nothing, or that checks first and then may do nothing", async () => {
  const pressesOf = async (code) => {
    const path = resolve(REPO, "apps/game/src/launcher/zz-screen.ts");
    const [{ messages }] = await guard.lintText(`export const a = ${code};`, { filePath: path });
    return messages.filter(({ ruleId }) => ruleId === PRESS_ACTS_RULE).map(({ messageId }) => messageId);
  };
  expect(await pressesOf("button(word, () => {}, { disabled: true })")).toEqual(["empty"]);
  expect(await pressesOf("kit.button(word, press ?? (() => undefined))")).toEqual(["empty"]);
  expect(await pressesOf("bigButton({ word, press: press ?? (() => {}) }, screen)")).toEqual(["empty"]);
  expect(await pressesOf("({ ask: () => members !== null && open(members) })")).toEqual(["checksFirst"]);
  expect(await pressesOf("button(word, () => members !== null && open(members))")).toEqual(["checksFirst"]);
  expect(await pressesOf("button(word, members && (() => open(members)))")).toEqual([]);
  expect(await pressesOf("useStore(() => ready && read())")).toEqual([]);
});

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { rawButtonGuardConfigs, RAW_BUTTON_RULE } from "./raw-button-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.tsx"],
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...rawButtonGuardConfigs] });

const rulesHit = async (source, path) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

describe("a screen presses through the kit's buttons, never a raw <button>", () => {
  it("refuses a raw button in a feature", async () => {
    expect(
      await rulesHit(`export const A = () => <button type="button">Go</button>;`, "apps/game/src/shell/zz.tsx"),
    ).toEqual([RAW_BUTTON_RULE]);
  });

  it("lets a feature use the kit's button and the kit draw its own", async () => {
    expect(await rulesHit(`export const A = () => <HudButton>Go</HudButton>;`, "apps/game/src/shell/zz.tsx")).toEqual(
      [],
    );
    expect(
      await rulesHit(
        `export const A = () => <button type="button">Go</button>;`,
        "apps/game/src/ui/design-system/kit/zz.tsx",
      ),
    ).toEqual([]);
  });
});

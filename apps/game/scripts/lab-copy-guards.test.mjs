import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { LAB_COPY_RULE, labCopyGuardConfigs } from "./lab-copy-guards.mjs";
import { wordAt } from "./words-table.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...labCopyGuardConfigs] });

const rulesHit = async (source, path = "apps/game/src/ui/features/debug/kit-lab/zz-guard-fixture.tsx") => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

const shown = (label) => `export const Card = () => <HudMedallion label=${JSON.stringify(label)} />;`;

describe("a lab reads the labels the game shows from the words table", () => {
  it("refuses a game label typed again in a lab", async () => {
    expect(await rulesHit(shown(wordAt("cosmetics.matchesYourAspect")))).toEqual([LAB_COPY_RULE]);
  });

  it.each([
    ["a label read from the words table", "export const Card = () => <HudMedallion label={words.dayBanner.today} />;"],
    ["a lab's own note, which the game never shows", shown("Medallions at three sizes")],
  ])("allows %s", async (_, source) => {
    expect(await rulesHit(source)).toEqual([]);
  });

  it("leaves the game's own components to the inline-phrase guard", async () => {
    expect(await rulesHit(shown(wordAt("cosmetics.matchesYourAspect")), "apps/game/src/ui/zz-guard-card.tsx")).toEqual(
      [],
    );
  });
});

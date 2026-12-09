import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { NATIVE_REVISION_RULE, nativeRevisionGuardConfigs } from "./native-revision-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({
  cwd: REPO,
  overrideConfigFile: true,
  overrideConfig: [BASE, ...nativeRevisionGuardConfigs],
});

const rulesHit = async (source, path) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

const REVISION_READ = `useNativeRevision(MODELS);\nconst row = store.get("Structure", key);`;
const SELECTION_READ = `const row = useNativeSelection(MODELS, (store) => store.get("Structure", key));`;

describe("a component reads native facts one way, through a selection", () => {
  it("refuses useNativeRevision in a component", async () => {
    expect(await rulesHit(REVISION_READ, "apps/game/src/ui/zz-guard-fixture.tsx")).toEqual([NATIVE_REVISION_RULE]);
  });

  it.each([
    ["a selection in a component", SELECTION_READ, "apps/game/src/ui/zz-guard-fixture.tsx"],
    ["the hook module that defines it", REVISION_READ, "apps/game/src/hooks/helpers/use-native-facts.ts"],
    ["a test that stands it in", REVISION_READ, "apps/game/src/ui/zz-guard-fixture.test.tsx"],
  ])("allows %s", async (_, source, path) => {
    expect(await rulesHit(source, path)).toEqual([]);
  });
});

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { expect, it } from "vitest";

import { RENDERER_INTERFACE_RULE, rendererInterfaceGuardConfigs } from "./renderer-interface-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const guard = new ESLint({
  cwd: REPO,
  overrideConfigFile: true,
  overrideConfig: [
    { files: ["**/*.{ts,tsx}"], languageOptions: { parser: tseslint.parser } },
    ...rendererInterfaceGuardConfigs,
  ],
});
const rulesHit = async (source, path) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map(({ ruleId }) => ruleId);
};
const RENDERER_FILE = "apps/game/src/three/scenes/zz-guard-fixture.ts";

it.each([
  ["React", 'import { createElement } from "react";'],
  ["React's DOM root", 'import { createRoot } from "react-dom/client";'],
  ["a store", 'import { useUIStore } from "@/hooks/store/use-ui-store";'],
  ["an interface type", 'import type { HudPart } from "@/ui/design-system/kit/hud-elements";'],
  ["interface code by a relative path", 'import { IS_MOBILE } from "../../ui/config";'],
  ["interface code loaded late", 'export const load = () => import("@/ui/config");'],
  ["interface code it passes on", 'export { IS_MOBILE } from "@/ui/config";'],
])("refuses the renderer %s", async (_name, source) => {
  expect(await rulesHit(source, RENDERER_FILE)).toEqual([RENDERER_INTERFACE_RULE]);
});

it.each([
  ["the renderer's own modules and shared ones", 'import "../map-layer";\nimport "@/utils/native-id";', RENDERER_FILE],
  ["a panel its store", 'import "@/hooks/store/use-ui-store";', "apps/game/src/ui/zz-guard-fixture.tsx"],
  ["a renderer test its store", 'import "@/hooks/store/use-ui-store";', "apps/game/src/three/zz-guard-fixture.test.ts"],
])("lets %s through", async (_name, source, path) => {
  expect(await rulesHit(source, path)).toEqual([]);
});

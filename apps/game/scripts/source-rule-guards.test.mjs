import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { sourceRuleGuardConfigs } from "./source-rule-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...sourceRuleGuardConfigs] });

const rulesHit = async (source, path) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

describe("the rules the client's source tests read from its text, held as lint guards", () => {
  it.each([
    [
      "a shared settings group importing launcher type",
      'import { TYPE } from "@/three/ui/ui-kit";',
      "apps/game/src/launcher/windows/link-lines.ts",
      "source-rule/match-uses-frame-kit",
    ],
    [
      "a match screen importing a launcher panel",
      'import { panel as draw } from "@/three/ui/ui-kit";',
      "apps/game/src/ui/features/frontier/frame/zz-guard-fixture.ts",
      "source-rule/match-uses-frame-kit",
    ],
    [
      "a screen that reads the season's number",
      "export const title = (game) => `Season ${game.season_number}`;",
      "apps/game/src/shell/zz-guard-fixture.ts",
      "source-rule/one-season-reader",
    ],
    [
      "a scene that starts a renderer of its own",
      'import { WebGPURenderer } from "three/webgpu";\nexport const renderer = new (WebGPURenderer as unknown as Surface)({ antialias: true });',
      "apps/game/src/three/race/zz-guard-fixture.ts",
      "source-rule/one-renderer-start",
    ],
    [
      "a scene that loads a renderer of its own late",
      'export const load = async () => {\n  const { WebGPURenderer } = await import("three/webgpu");\n  return new WebGPURenderer();\n};',
      "apps/game/src/three/race/zz-guard-fixture.ts",
      "source-rule/one-renderer-start",
    ],
    [
      "a debug page that starts three's own renderer",
      'import { WebGPURenderer } from "three/webgpu";\nexport const renderer = new WebGPURenderer();',
      "apps/game/src/ui/features/debug/kit-lab/render-model.ts",
      "source-rule/starts-the-client-renderer",
    ],
    [
      "a screen that formats a profile's name itself",
      "export const name = (profile) => displayPlayerName(profile.address, profile.name);",
      "apps/game/src/ui/features/zz-guard-fixture.ts",
      "source-rule/one-name-formatter",
    ],
    [
      "a launcher screen that dresses itself as a match",
      'import { matchLook } from "@/three/game-ui/match-look";\nexport const look = matchLook("frontier", true);',
      "apps/game/src/launcher/zz-guard-fixture.ts",
      "source-rule/launcher-wears-the-worn-look",
    ],
    [
      "a match's screen that builds its look with no least letter",
      'import { hudLook } from "@/three/ui/hud-look";\nexport const look = hudLook("frontier", false);',
      "apps/game/src/ui/features/zz-guard-fixture.ts",
      "source-rule/match-look-keeps-its-least-letter",
    ],
    [
      "a core view that names a player from a name it read",
      "export const owner = (row) => displayPlayerName(row.owner, row.ownerName);",
      "packages/core/src/utils/zz-guard-fixture.ts",
      "source-rule/core-names-by-resolver",
    ],
    [
      "a test that walks the client's folders",
      'export const files = readdirSync("src", { recursive: true }).filter((file) => /\\.tsx?$/.test(file));',
      "apps/game/src/zz-guard-fixture.test.ts",
      "source-rule/no-source-scan-test",
    ],
    [
      "a test that reads a source file's text",
      'export const app = readFileSync(resolve(import.meta.dirname, "../app.tsx"), "utf8");',
      "apps/game/src/shell/zz-guard-fixture.test.ts",
      "source-rule/no-source-scan-test",
    ],
    [
      "a test that reads a source file through a path it built",
      'const PROVIDER = join(ROOT, "packages/provider/src/index.ts");\nexport const provider = readFileSync(PROVIDER, "utf8");',
      "apps/game/src/lab/zz-guard-fixture.test.ts",
      "source-rule/no-source-scan-test",
    ],
    [
      "a test that reads a source file named in a template",
      'export const app = readFileSync(`${SRC}/shell/app.tsx`, "utf8");',
      "apps/game/src/shell/zz-guard-fixture.test.ts",
      "source-rule/no-source-scan-test",
    ],
    [
      "a test that reads each source file of a list",
      'const callers = ["../app.tsx"];\nexport const texts = callers.map((path) => readFileSync(join(__dirname, path), "utf8"));',
      "apps/game/src/shell/zz-guard-fixture.test.ts",
      "source-rule/no-source-scan-test",
    ],
  ])("refuses %s", async (_, source, path, rule) => {
    expect(await rulesHit(source, path)).toEqual([rule]);
  });

  it.each([
    ["the season's one reader", "export const title = (game) => game.season_number;", "apps/game/src/shell/season.ts"],
    [
      "the client's one name formatter",
      "export const name = (profile) => displayPlayerName(profile.address, profile.name);",
      "apps/game/src/services/identity/player-profiles.ts",
    ],
    [
      "a scene that names the renderer's type",
      'import type { WebGPURenderer } from "three/webgpu";\nexport type Surface = Pick<WebGPURenderer, "render">;',
      "apps/game/src/three/race/zz-guard-fixture.ts",
    ],
    [
      "a match's chat in its own look",
      'import { matchLook } from "@/three/game-ui/match-look";\nexport const look = matchLook("blitz", false);',
      "apps/game/src/launcher/match-chat/zz-guard-fixture.ts",
    ],
    [
      "a debug page that starts the client's renderer",
      'import { WebGPURenderer } from "@/three/webgpu-renderer";\nexport const renderer = new WebGPURenderer();',
      "apps/game/src/ui/features/debug/kit-lab/render-model.ts",
    ],
    [
      "core naming through the client's resolver",
      "export const a = (row) => displayPlayerName(row.owner, playerName(row.owner));\nexport const b = (owner) => displayPlayerName(owner, resolvePlayerName?.(owner));",
      "packages/core/src/utils/zz-guard-fixture.ts",
    ],
    [
      "a test that lists the models the game ships",
      'export const models = readdirSync(new URL("../../../public/models/ships", import.meta.url)).filter((file) => file.endsWith(".glb"));',
      "apps/game/src/three/zz-guard-fixture.test.ts",
    ],
    [
      "a test that reads a fixture through a path it built",
      'const ROWS = join(import.meta.dirname, "rows.json");\nexport const rows = readFileSync(ROWS, "utf8");',
      "apps/game/src/shell/zz-guard-fixture.test.ts",
    ],
    [
      "a test that reads each fixture of a list",
      'export const texts = ["rows.json"].map((path) => readFileSync(join(__dirname, path), "utf8"));',
      "apps/game/src/shell/zz-guard-fixture.test.ts",
    ],
    [
      "a test that reads a fixture that is not source",
      'export const rows = readFileSync(resolve(import.meta.dirname, "rows.json"), "utf8");',
      "apps/game/src/shell/zz-guard-fixture.test.ts",
    ],
  ])("lets %s through", async (_, source, path) => {
    expect(await rulesHit(source, path)).toEqual([]);
  });
});

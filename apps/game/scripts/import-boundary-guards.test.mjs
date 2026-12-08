import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

import { IMPORT_BOUNDARY_RULE, importBoundaryGuardConfigs } from "./import-boundary-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const guard = new ESLint({
  cwd: REPO,
  overrideConfigFile: true,
  overrideConfig: [
    { files: ["**/*.{ts,tsx}"], linterOptions: { noInlineConfig: true } },
    ...importBoundaryGuardConfigs,
  ],
});

const rulesHit = async (source, file) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, file) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

const COLD_LINKS = 'import { coldLinksScript } from "../../scripts/client-playtest/cold-links.mjs";\n';

describe("a player's build carries no bench script", () => {
  it("refuses the client importing the bench's cold links", async () => {
    expect(await rulesHit(COLD_LINKS, "apps/game/src/three/zz-guard-fixture.ts")).toEqual([IMPORT_BOUNDARY_RULE]);
  });

  it("lets a test drive the client with the playtest's scripts", async () => {
    expect(await rulesHit(COLD_LINKS, "apps/game/src/three/zz-guard-fixture.test.ts")).toEqual([]);
  });

  it("refuses a config carrying the bench's cold links", async () => {
    expect(await rulesHit(COLD_LINKS, "apps/game/src/config/zz-guard-fixture.ts")).toEqual([IMPORT_BOUNDARY_RULE]);
  });
});

describe("a config loads no scene", () => {
  it.each([
    'import { FRONTIER_CAMP_MODEL_PATH } from "@/three/structures/frontier-beast";\n',
    'import { MODE_MODEL_PATHS } from "../../three/constants/mode-model-paths";\n',
    'import { Color } from "three";\n',
  ])("refuses a config or its test importing %s", async (source) => {
    expect(await rulesHit(source, "apps/game/src/config/game-modes/zz-guard-fixture.ts")).toEqual([
      IMPORT_BOUNDARY_RULE,
    ]);
    expect(await rulesHit(source, "apps/game/src/config/game-modes/zz-guard-fixture.test.ts")).toEqual([
      IMPORT_BOUNDARY_RULE,
    ]);
  });

  it("lets the renderer read the game's modes", async () => {
    const source = 'import { getGameModeConfig } from "@/config/game-modes";\n';
    expect(await rulesHit(source, "apps/game/src/three/constants/zz-guard-fixture.ts")).toEqual([]);
    expect(await rulesHit(source, "apps/game/src/config/game-modes/zz-guard-fixture.ts")).toEqual([]);
  });
});

describe("the notifications root carries no mail", () => {
  it.each(['export * from "./player-emails";\n', 'import { EMAIL_ART } from "./email-art.gen";\n'])(
    "refuses the root or a module it exports reaching %s",
    async (source) => {
      expect(await rulesHit(source, "packages/notifications/src/index.ts")).toEqual([IMPORT_BOUNDARY_RULE]);
      expect(await rulesHit(source, "packages/notifications/src/delivery.ts")).toEqual([IMPORT_BOUNDARY_RULE]);
    },
  );

  it("lets the mail templates read their art", async () => {
    const source = 'import { EMAIL_ART } from "./email-art.gen";\n';
    expect(await rulesHit(source, "packages/notifications/src/player-emails.ts")).toEqual([]);
  });
});

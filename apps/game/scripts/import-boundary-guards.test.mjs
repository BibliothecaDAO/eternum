import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

import { IMPORT_BOUNDARY_RULE, importBoundaryGuardConfigs, LAZY_PROPERTY_RULE } from "./import-boundary-guards.mjs";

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

describe("a component loads with its chunk through the one loader that survives a reload for a lost chunk", () => {
  const REACT_LAZY = 'import { lazy } from "react";\nexport const Page = lazy(() => import("./page"));\n';

  it("refuses React's own lazy in the client and in a config", async () => {
    expect(await rulesHit(REACT_LAZY, "apps/game/src/shell/zz-guard-fixture.tsx")).toEqual([IMPORT_BOUNDARY_RULE]);
    expect(await rulesHit(REACT_LAZY, "apps/game/src/config/zz-guard-fixture.ts")).toEqual([IMPORT_BOUNDARY_RULE]);
  });

  it("refuses React's lazy reached through the default import", async () => {
    const source = 'import React from "react";\nexport const Page = React.lazy(() => import("./page"));\n';
    expect(await rulesHit(source, "apps/game/src/shell/zz-guard-fixture.tsx")).toEqual([LAZY_PROPERTY_RULE]);
  });

  it("lets the loader itself use it, and the client use the loader", async () => {
    expect(await rulesHit(REACT_LAZY, "apps/game/src/utils/lazy-component.ts")).toEqual([]);
    const loader =
      'import { lazyComponent } from "@/utils/lazy-component";\nexport const Page = lazyComponent(() => import("./page"), "Page");\n';
    expect(await rulesHit(loader, "apps/game/src/shell/zz-guard-fixture.tsx")).toEqual([]);
  });

  it("still keeps the bench's scripts out of the loader", async () => {
    expect(await rulesHit(COLD_LINKS, "apps/game/src/utils/lazy-component.ts")).toEqual([IMPORT_BOUNDARY_RULE]);
  });
});

describe("the match's frame follows what it shows, never the clock's seconds", () => {
  const RAW_CLOCK = 'import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";\n';

  it("refuses the raw clock in the frame and lets a sheet read it", async () => {
    expect(await rulesHit(RAW_CLOCK, "apps/game/src/ui/features/frontier/frame/zz-guard-fixture.ts")).toEqual([
      IMPORT_BOUNDARY_RULE,
    ]);
    expect(await rulesHit(RAW_CLOCK, "apps/game/src/ui/features/frontier/cart/zz-guard-fixture.tsx")).toEqual([]);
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

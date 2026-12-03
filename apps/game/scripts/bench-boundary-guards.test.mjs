import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

import { BENCH_BOUNDARY_RULE, benchBoundaryGuardConfigs } from "./bench-boundary-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const guard = new ESLint({
  cwd: REPO,
  overrideConfigFile: true,
  overrideConfig: [{ files: ["**/*.{ts,tsx}"], linterOptions: { noInlineConfig: true } }, ...benchBoundaryGuardConfigs],
});

const rulesHit = async (source, file) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, file) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

const COLD_LINKS = 'import { coldLinksScript } from "../../scripts/client-playtest/cold-links.mjs";\n';

describe("a player's build carries no bench script", () => {
  it("refuses the client importing the bench's cold links", async () => {
    expect(await rulesHit(COLD_LINKS, "apps/game/src/three/zz-guard-fixture.ts")).toEqual([BENCH_BOUNDARY_RULE]);
  });

  it("lets a test drive the client with the playtest's scripts", async () => {
    expect(await rulesHit(COLD_LINKS, "apps/game/src/three/zz-guard-fixture.test.ts")).toEqual([]);
  });
});

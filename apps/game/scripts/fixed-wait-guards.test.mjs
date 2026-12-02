import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

import { FIXED_WAIT_RULE, fixedWaitGuardConfigs } from "./fixed-wait-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const STEP_FILE = "apps/game/scripts/client-playtest/zz-guard-fixture.mjs";
const guard = new ESLint({
  cwd: REPO,
  overrideConfigFile: true,
  overrideConfig: [{ linterOptions: { noInlineConfig: true } }, ...fixedWaitGuardConfigs],
});

const rulesHit = async (source) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, STEP_FILE) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

describe("a playtest step waits by reading, and stops when its run is cancelled", () => {
  it.each([
    ["a fixed sleep", "export const step = async () => { await sleep(1_500); };"],
    ["the owner's fixed sleep", "export const step = async ({ owner }) => { await owner.sleep(6_000); };"],
    ["a timer", "export const step = () => new Promise((done) => setTimeout(done, 400));"],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(source)).toEqual([FIXED_WAIT_RULE]);
  });

  it("lets a read that pauses through the run's own cancellable sleep through", async () => {
    expect(
      await rulesHit(
        "export const step = ({ browser, owner }) => readUntil(() => browser.read('ready'), Boolean, 30_000, { pause: owner.sleep });",
      ),
    ).toEqual([]);
  });
});

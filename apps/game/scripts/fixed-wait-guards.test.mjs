import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

import { FIXED_WAIT_RULE, fixedWaitGuardConfigs } from "./fixed-wait-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const STEP_FILE = "apps/game/scripts/client-playtest/zz-guard-fixture.mjs";
const TEST_FILE = "apps/game/src/zz-guard-fixture.test.ts";
const guard = new ESLint({
  cwd: REPO,
  overrideConfigFile: true,
  overrideConfig: [{ linterOptions: { noInlineConfig: true } }, ...fixedWaitGuardConfigs],
});

const rulesHit = async (source, file = STEP_FILE) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, file) });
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

describe("a unit test waits for what it needs, never for a guessed time", () => {
  it.each([
    ["an awaited timer", "it('reads', async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });"],
    [
      "a timer awaited through act",
      "it('reads', async () => { await act(async () => new Promise((r) => setTimeout(r))); });",
    ],
    ["a timer in a block", "it('reads', async () => { await new Promise((r) => { window.setTimeout(r, 5); }); });"],
    ["an awaited sleep", "it('reads', async () => { await sleep(100); });"],
    [
      "a timer behind a helper",
      "const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); it('reads', async () => { await wait(10); });",
    ],
    ["a mock that answers late", "const fetch = () => new Promise((answer) => setTimeout(answer, 120_000));"],
    [
      "a mock that answers after a while",
      "const read = () => new Promise((answer) => setTimeout(() => answer(7), 50));",
    ],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(source, TEST_FILE)).toEqual([FIXED_WAIT_RULE]);
  });

  it.each([
    ["a wait for what it needs", "it('reads', async () => { await vi.waitFor(() => expect(read()).toBe(1)); });"],
    ["a mock that never answers", "const fetch = () => new Promise(() => {});"],
    ["the fake clock", "it('reads', () => { vi.useFakeTimers(); vi.advanceTimersByTime(20); });"],
  ])("lets %s through", async (_, source) => {
    expect(await rulesHit(source, TEST_FILE)).toEqual([]);
  });
});

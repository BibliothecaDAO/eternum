import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  FIXED_WAIT_RULE,
  findPythonFixedWaits,
  fixedWaitGuardConfigs,
  WATCH_WINDOW_RULE,
} from "./fixed-wait-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const STEP_FILE = "apps/game/scripts/client-playtest/zz-guard-fixture.mjs";
const PROOF_FILE = "apps/game/scripts/zz-guard-fixture.mjs";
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

  it.each([
    ["a fixed sleep", "export const prove = async () => { await sleep(500); };"],
    ["a page's fixed wait", "export const prove = async (page) => { await page.waitForTimeout(300); };"],
    ["a browser's timed wait", 'export const prove = (browser) => browser.run(["wait", "5000"]);'],
    ["a browser's timed wait of a number", 'export const prove = (browser) => browser.run(["wait", String(2_000)]);'],
    [
      "a browser's wait for a named time",
      'const HOLD_MS = "1500";\nexport const prove = (run) => run("wait", HOLD_MS);',
    ],
  ])("refuses %s in any script, not only a playtest step", async (_, source) => {
    expect(await rulesHit(source, PROOF_FILE)).toEqual([FIXED_WAIT_RULE]);
  });

  it.each([
    ["a wait on the page", "export const prove = (b) => waitFor(b, \"document.fonts.status === 'loaded'\", 5_000);"],
    [
      "a browser's wait on a condition",
      'export const prove = (browser) => browser.run(["wait", "--fn", "window.ready"]);',
    ],
    [
      "a browser's wait for a named element",
      'const COLUMN = "[data-hud-column]";\nexport const prove = (run) => run("wait", COLUMN);',
    ],
  ])("lets %s through in any script", async (_, source) => {
    expect(await rulesHit(source, PROOF_FILE)).toEqual([]);
  });

  it("counts a window a step measures against its file's budget, so a new one is never let through unseen", async () => {
    expect(await rulesHit("export const prove = () => watchFor(6_000);", PROOF_FILE)).toEqual([WATCH_WINDOW_RULE]);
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
    ["the runtime's own sleep", "it('reads', async () => { await Bun.sleep(20); });"],
    ["an awaited pause", "it('reads', async () => { await pause(2_000); });"],
    [
      "a timer behind a helper",
      "const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); it('reads', async () => { await wait(10); });",
    ],
    ["a mock that answers late", "const fetch = () => new Promise((answer) => setTimeout(answer, 120_000));"],
    [
      "a timer on a clock that fakes only the date",
      "it('reads', async () => { vi.useFakeTimers({ toFake: ['Date'] }); await new Promise((r) => setTimeout(r, 5)); });",
    ],
    [
      "a timer after the real clock is back",
      "it('reads', async () => { vi.useFakeTimers(); vi.useRealTimers(); await new Promise((r) => setTimeout(r, 5)); });",
    ],
    [
      "a timer on a fake clock that moves with real time",
      "it('reads', async () => { vi.useFakeTimers({ shouldAdvanceTime: true }); await new Promise((r) => setTimeout(r, 50)); });",
    ],
    [
      "a helper of the file's fake clock called after a test turns the real clock back on",
      "beforeEach(() => vi.useFakeTimers()); const after = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); it('reads', async () => { vi.useRealTimers(); await after(50); });",
    ],
    [
      "a timer in a block whose own beforeEach turns the real clock back on",
      "beforeEach(() => vi.useFakeTimers()); describe('x', () => { beforeEach(() => vi.useRealTimers()); it('reads', async () => { await new Promise((r) => setTimeout(r, 50)); }); });",
    ],
    [
      "a timer in a block whose own beforeEach body turns the real clock back on",
      "beforeEach(() => vi.useFakeTimers()); describe('x', () => { beforeEach(() => { vi.useRealTimers(); }); it('reads', async () => { await new Promise((r) => setTimeout(r, 50)); }); });",
    ],
    [
      "a helper of the test's fake clock called after the real clock is back",
      "it('reads', async () => { vi.useFakeTimers(); const after = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); vi.useRealTimers(); await after(50); });",
    ],
    [
      "a timer before the fake clock starts",
      "it('reads', async () => { await new Promise((r) => setTimeout(r, 5)); vi.useFakeTimers(); });",
    ],
    [
      "a mock that answers after a while",
      "const read = () => new Promise((answer) => setTimeout(() => answer(7), 50));",
    ],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(source, TEST_FILE)).toEqual([FIXED_WAIT_RULE]);
  });

  it("leaves a pause in the realms Worker's tests to the check that counts them per file, and refuses a sleep there", async () => {
    const realmsTest = "apps/realms/server/zz-guard-fixture.test.ts";
    expect(await rulesHit("it('reads', async () => { await pause(2_000); });", realmsTest)).toEqual([]);
    expect(await rulesHit("it('reads', async () => { await sleep(2_000); });", realmsTest)).toEqual([FIXED_WAIT_RULE]);
  });

  it.each([
    ["a wait for what it needs", "it('reads', async () => { await vi.waitFor(() => expect(read()).toBe(1)); });"],
    ["a mock that never answers", "const fetch = () => new Promise(() => {});"],
    ["the fake clock", "it('reads', () => { vi.useFakeTimers(); vi.advanceTimersByTime(20); });"],
    [
      "an answer the test's fake clock brings",
      "it('reads', async () => { vi.useFakeTimers(); const read = () => new Promise((answer) => setTimeout(answer, 300)); });",
    ],
    [
      "an answer the test's fake clock brings before the test ends on the real clock",
      "it('reads', async () => { vi.useFakeTimers(); await new Promise((r) => setTimeout(r, 300)); vi.useRealTimers(); });",
    ],
    [
      "an answer the file's fake clock brings",
      "beforeEach(() => vi.useFakeTimers()); const after = (ms) => new Promise((resolve) => setTimeout(resolve, ms));",
    ],
  ])("lets %s through", async (_, source) => {
    expect(await rulesHit(source, TEST_FILE)).toEqual([]);
  });

  it.each(["deploy/athanor/scripts", "apps/launch-service/src", "apps/realms/server", "packages/core/src", "config"])(
    "holds the tests of %s too",
    async (folder) => {
      const source = "it('reads', async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });";
      expect(await rulesHit(source, `${folder}/zz-guard-fixture.test.ts`)).toEqual([FIXED_WAIT_RULE]);
    },
  );
});

describe("a Python script waits for what it needs, and paces a rate limit only through its pace()", () => {
  const scriptsAt = (source) => {
    const repo = mkdtempSync(join(tmpdir(), "fixed-waits-"));
    mkdirSync(join(repo, "apps/game/scripts/live"), { recursive: true });
    writeFileSync(join(repo, "apps/game/scripts/live/fetch.py"), source);
    return repo;
  };

  it("refuses a sleep outside pace()", () => {
    const repo = scriptsAt("import time\n\ndef fetch():\n    time.sleep(2)\n");
    try {
      expect(findPythonFixedWaits(repo, {}).map((hit) => hit.split(" ")[0])).toEqual([
        "apps/game/scripts/live/fetch.py:4",
      ]);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it("lets pace() through as often as its file's count allows, and no more", () => {
    const repo = scriptsAt("import time\n\ndef pace(seconds):\n    time.sleep(seconds)\n\ndef fetch():\n    pace(2)\n");
    const file = "apps/game/scripts/live/fetch.py";
    try {
      expect(findPythonFixedWaits(repo, { [file]: 1 })).toEqual([]);
      expect(findPythonFixedWaits(repo, {}).map((hit) => hit.split(" ")[0])).toEqual([file]);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});

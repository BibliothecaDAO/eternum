import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

import { ACT_WAIT_RULE, actWaitGuardConfigs } from "./act-wait-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const TEST_FILE = "apps/game/src/zz-guard-fixture.test.tsx";
const guard = new ESLint({
  cwd: REPO,
  overrideConfigFile: true,
  overrideConfig: [{ files: ["**/*.{ts,tsx}"], linterOptions: { noInlineConfig: true } }, ...actWaitGuardConfigs],
});

const rulesHit = async (source, file = TEST_FILE) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, file) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

describe("a test waits where React can render what it waits for", () => {
  it.each([
    ["a wait returned from act", "it('shows', () => act(() => vi.waitFor(() => expect(shown()).toBe(true))));"],
    [
      "a wait awaited in act",
      "it('shows', async () => { await act(async () => { await waitFor(() => shown()); }); });",
    ],
    ["a found button pressed in act", "it('picks', () => act(async () => (await vi.waitFor(() => pick())).click()));"],
    ["a waitUntil in act", "it('shows', () => act(() => vi.waitUntil(() => shown())));"],
    ["a wait in a helper act runs", "const shownIn = () => act(() => [1].map(() => vi.waitFor(() => shown())));"],
  ])("refuses %s", async (_, source) => {
    expect(await rulesHit(source)).toEqual([ACT_WAIT_RULE]);
  });

  it.each([
    [
      "a wait outside act",
      "it('shows', async () => { await act(async () => open()); await vi.waitFor(() => shown()); });",
    ],
    ["a wait on state through stateSettles", "it('loads', () => stateSettles(() => expect(loaded()).toBe(true)));"],
    [
      "a found button pressed after the wait",
      "it('picks', async () => { const pick = await vi.waitFor(() => button()); await act(async () => pick.click()); });",
    ],
  ])("lets %s through", async (_, source) => {
    expect(await rulesHit(source)).toEqual([]);
  });

  it("lets the one wait on state React does not draw, in the testing module, through", async () => {
    expect(
      await rulesHit(
        "export const stateSettles = (check) => act(async () => void (await vi.waitFor(check)));",
        "apps/game/src/testing/settles.ts",
      ),
    ).toEqual([]);
  });

  it("refuses the same wait in any other source module", async () => {
    expect(
      await rulesHit(
        "export const settles = (check) => act(() => vi.waitFor(check));",
        "apps/game/src/testing/other.ts",
      ),
    ).toEqual([ACT_WAIT_RULE]);
  });
});

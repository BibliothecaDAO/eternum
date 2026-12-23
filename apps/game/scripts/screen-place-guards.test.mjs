import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { expect, it } from "vitest";

import { SCREEN_PLACE_RULE, screenPlaceGuardConfigs } from "./screen-place-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: screenPlaceGuardConfigs });

const rulesHit = async (source, path) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

const PLACED =
  "expect(bar.getBoundingClientRect().top).toBe(12); expect(parseFloat(tab.style.width)).toBeLessThan(40);";

it("refuses a screen's test that compares where a part stands or how large it is", async () => {
  expect(await rulesHit(PLACED, "apps/game/src/shell/zz.test.tsx")).toEqual([SCREEN_PLACE_RULE, SCREEN_PLACE_RULE]);
});

it("lets a screen's test read words, presses and the game's own figures, a race's height and a word named left included", async () => {
  const pressed = `expect(button.textContent).toBe(words.play); expect(play).toHaveBeenCalledWith({ width: 3 });
    expect(standings.map((row) => row.height)).toEqual([64_000]); expect(tray.named(words.left)?.textContent).toBe("4m");`;
  expect(await rulesHit(pressed, "apps/game/src/shell/zz.test.tsx")).toEqual([]);
});

it("leaves the interface kit free to measure its own parts", async () => {
  expect(await guard.calculateConfigForFile(resolve(REPO, "apps/game/src/three/ui/parts/zz.test.ts"))).toBeUndefined();
});

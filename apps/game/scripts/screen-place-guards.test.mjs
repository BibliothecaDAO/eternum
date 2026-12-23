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

const SCREEN_TEST = "apps/game/src/shell/zz.test.tsx";

it("refuses a screen's test that measures, wherever it does: in the check, before it, in a helper, through a style taken apart or through the layout", async () => {
  const inTheCheck = `expect(bar.getBoundingClientRect().top).toBe(12);`;
  const beforeIt = `const box = bar.getBoundingClientRect(); expect(box.top).toBe(12);`;
  const inAHelper = `const leftOf = (part) => parseFloat(part.style.left); expect(leftOf(first)).toBe(leftOf(second));`;
  const inTheMatcher = `expect(12).toBeLessThan(parseFloat(tab.style.width));`;
  const throughTheLayout = `import { UiLayout } from "@/three/ui/ui-layout"; expect(new UiLayout().place(card).x).toBe(3);`;
  const throughATakenStyle = `const widths = bars.map(({ style }) => parseFloat(style.width));`;
  const byAChosenSide = `const at = (part, side) => parseFloat(part.style[side]);`;
  const takenApart = `const { left } = part.style;`;
  const takenApartInOneGo = `const widthOf = ({ style: { width } }) => parseFloat(width);`;
  const measured = [inTheCheck, beforeIt, inAHelper, inTheMatcher, throughTheLayout];
  const taken = [throughATakenStyle, byAChosenSide, takenApart, takenApartInOneGo];
  for (const source of [...measured, ...taken])
    expect(await rulesHit(source, SCREEN_TEST), source).toEqual([SCREEN_PLACE_RULE]);
});

it("lets a screen's test read words, presses and the game's own figures, and give its page a size", async () => {
  const played = `expect(button.textContent).toBe(words.play); expect(play).toHaveBeenCalledWith({ width: 3 });
    expect(standings.map((row) => row.height)).toEqual([64_000]); expect(tray.named(words.left)?.textContent).toBe("4m");
    surface.style.width = "390px"; button.getBoundingClientRect = () => rect;`;
  expect(await rulesHit(played, SCREEN_TEST)).toEqual([]);
});

it("holds a screen's test to it, and leaves the interface kit free to measure its own parts", async () => {
  const isHeld = async (path) => {
    const config = await guard.calculateConfigForFile(resolve(REPO, path));
    return Object.hasOwn(config?.rules ?? {}, SCREEN_PLACE_RULE);
  };
  expect(await isHeld(SCREEN_TEST)).toBe(true);
  expect(await isHeld("apps/game/src/three/ui/parts/zz.test.ts")).toBe(false);
});

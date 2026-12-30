import { act } from "react";
import { readExpeditionRules } from "@bibliothecadao/eternum";
import { expect, it, vi } from "vitest";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { questScenario } from "@/lab/game/quest-scenario";
import { host, playFrontierHud, renderHudOn, viewport } from "@/testing/frontier/frontier-hud-page";
import { nonEmpty } from "@/testing/non-empty";
import { type LessonDoor, type LessonLine, type LessonLines, words } from "@/ui/design-system/kit/words";

import { shownDayClock } from "../hud/day-clock";
import { closeDeployOrder } from "../hud/one-panel";
import { OPENING_RULES } from "../opening/opening-fixtures";
import { type LessonScreen, lineOn, saidWith } from "./lesson-line";

vi.setConfig({ testTimeout: 30_000 });
playFrontierHud();

const SCREENS = ["desktop", "phone"] as const satisfies readonly LessonScreen[];
const { actions, completed, doors, goTo } = words.opening;

const LINES: readonly { of: string; line: LessonLine | LessonLines; view?: "hex" }[] = [
  ...Object.entries(actions).map(([moment, line]) => ({ of: moment, line })),
  ...Object.entries(completed).map(([moment, { line }]) => ({
    of: `${moment}, done`,
    line: typeof line === "function" ? line(OPENING_RULES) : line,
  })),
  { of: "the way to the Realm", line: goTo.realm },
  { of: "the way to the map", line: goTo.map, view: "hex" },
];

const onEveryScreen = LINES.flatMap(({ of, line, view }) =>
  SCREENS.map((screen) => ({
    of,
    screen,
    view,
    told: lineOn(line, screen),
  })),
);

const buttonDrawnWith = (word: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll<HTMLButtonElement>("button")]
    .filter((button) => button.textContent?.includes(word))
    .sort((one, other) => one.textContent!.length - other.textContent!.length)[0];

const press = async (button: HTMLButtonElement | null | undefined, what: string): Promise<void> => {
  expect(button, `${what} is drawn as a button`).toBeTruthy();
  await act(async () => button!.click());
};

const openOn = async (screen: LessonScreen, view: "map" | "hex" = "map"): Promise<number> => {
  const scenario = questScenario();
  viewport.set(screen === "desktop" ? 1440 : 390);
  useUIStore.getState().selectOnMap(null);
  await renderHudOn(scenario, view);
  return shownDayClock(readExpeditionRules(scenario.store, 1)!, scenario.startsAt).day!;
};

const pressThrough = async (path: readonly LessonDoor[], day: number): Promise<void> => {
  for (const door of nonEmpty(path)) {
    const name = door(day);
    await press(buttonDrawnWith(name), name);
    if (door === doors.deploy) {
      const sheet = host.querySelector(`[data-kit-sheet][aria-label="${name}"]`);
      expect(sheet).not.toBeNull();
      act(closeDeployOrder);
      expect(useUIStore.getState().pendingMilitaryAction).toBeNull();
    }
  }
};

const sendingToAControl = onEveryScreen.flatMap(({ told, ...rest }) =>
  typeof told === "string" ? [] : [{ ...rest, told }],
);

it.each(sendingToAControl)("$of: every control it names is drawn and pressed in turn ($screen)", async (lesson) => {
  const day = await openOn(lesson.screen, lesson.view);
  const names = lesson.told.path.map((door) => door(day));
  const said = saidWith(lesson.told, day);
  expect(names.map((name) => said.indexOf(name))).toEqual(
    names.map((name) => said.indexOf(name)).sort((one, other) => one - other),
  );
  for (const name of nonEmpty(names)) expect(said).toContain(name);
  await pressThrough(lesson.told.path, day);
});

const pressesAHudControl = (line: string): boolean =>
  Object.values(doors).some((door) => {
    const [name] = door(OPENING_RULES.day).split(" ");
    return new RegExp(`\\b(tap|press|open)\\b[^.]*\\b${name}\\b`, "i").test(line);
  });

it("presses a control of the HUD only by the name it draws, wherever the line says so", () => {
  expect(pressesAHudControl(`Pick an army, then tap ${doors.deploy()}.`)).toBe(true);
  expect(pressesAHudControl(`Wait for stamina, or open ${doors.shop()}.`)).toBe(true);
  const plain = onEveryScreen.flatMap(({ told }) => (typeof told === "string" ? [told] : []));
  expect(nonEmpty(plain).filter(pressesAHudControl)).toEqual([]);
});

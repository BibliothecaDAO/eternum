import { act } from "react";
import { readExpeditionRules } from "@bibliothecadao/eternum";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { questScenario } from "@/lab/game/quest-scenario";
import { host, playFrontierHud, renderHudOn, viewport } from "@/testing/frontier/frontier-hud-page";
import { nonEmpty } from "@/testing/non-empty";
import { type LessonDoor, type LessonLine, type LessonLines, words } from "@/ui/design-system/kit/words";

import { type PhoneFoot, usePhoneFoot } from "../frame/phone-foot";
import { shownDayClock } from "../hud/day-clock";
import { OPENING_RULES } from "../opening/opening-fixtures";
import { type LessonScreen, lineOn, saidWith } from "./lesson-line";

vi.setConfig({ testTimeout: 30_000 });
playFrontierHud();

const SCREENS = ["desktop", "bar", "armiesOpen", "armyPicked"] as const satisfies readonly LessonScreen[];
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
  SCREENS.filter((screen) => !(view === "hex" && screen === "armyPicked")).map((screen) => ({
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

const pickTheFirstArmy = () =>
  press(host.querySelector<HTMLButtonElement>(`[aria-label="${words.armies}"] button`), "an army");

const footShown = (): PhoneFoot => {
  let foot: PhoneFoot = "bar";
  const Read = () => {
    foot = usePhoneFoot();
    return null;
  };
  const probe = createRoot(document.createElement("div"));
  act(() => probe.render(<Read />));
  act(() => probe.unmount());
  return foot;
};

const openOn = async (screen: LessonScreen, view: "map" | "hex" = "map"): Promise<number> => {
  const scenario = questScenario();
  viewport.set(screen === "desktop" ? 1440 : 390);
  useUIStore.getState().selectOnMap(null);
  await renderHudOn(scenario, view);
  if (screen === "armiesOpen" || screen === "armyPicked") await press(buttonDrawnWith(words.armies), words.armies);
  if (screen === "armyPicked") await pickTheFirstArmy();
  if (screen !== "desktop") expect(footShown()).toBe(screen);
  return shownDayClock(readExpeditionRules(scenario.store, 1)!, scenario.startsAt).day!;
};

const pressThrough = async (path: readonly LessonDoor[], day: number): Promise<void> => {
  for (const door of path) {
    if (door === doors.relics && footShown() === "armiesOpen") await pickTheFirstArmy();
    const name = door(day);
    await press(buttonDrawnWith(name), name);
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
  expect(pressesAHudControl(`Pick an army, then tap ${doors.relics(1)}.`)).toBe(true);
  expect(pressesAHudControl(`Wait for stamina, or open ${doors.shop(1)}.`)).toBe(true);
  const plain = onEveryScreen.flatMap(({ told }) => (typeof told === "string" ? [told] : []));
  expect(nonEmpty(plain).filter(pressesAHudControl)).toEqual([]);
});

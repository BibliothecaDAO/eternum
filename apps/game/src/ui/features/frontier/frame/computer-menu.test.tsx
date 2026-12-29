import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it } from "vitest";

import { drawPart } from "@/testing/drawn-part";
import { installLabGame } from "@/testing/frontier/fixture-game";
import { InGame } from "@/testing/in-game";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { placeDoors } from "./places";
import { useMenuView } from "./use-menu-view";
import { usePlaceViews } from "./use-place-views";

interface Waiting {
  feedUnread: number;
  newSteps: number;
  remind: boolean;
}

const LOOK = hudLook("frontier", false);

let clear: (() => void) | undefined;
afterEach(() => clear?.());

const drawMenuWith = (waiting: Waiting) => {
  giveTestPageAnInterfaceSurface();
  const opened: (string | null)[] = [];
  const state = {
    ...waiting,
    form: "desktop",
    desktop: true,
    openSurface: (key: string | null) => opened.push(key),
    shop: true,
  } as const;
  let drawn: ReturnType<typeof drawPart>;
  const Drawn = () => {
    const places = usePlaceViews({ ...state, surface: "menu", chatUnread: 0 });
    const list = useMenuView({ ...state, achievements: true });
    drawn ??= drawPart(LOOK, column([placeDoors(LOOK, places), list(LOOK, 400, 600)]));
    return null;
  };
  const root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <MemoryRouter>
        <InGame store={installLabGame("frontier", false)}>
          <Drawn />
        </InGame>
      </MemoryRouter>,
    ),
  );
  act(() => root.unmount());
  clear = drawn!.clear;
  const { surface } = drawn!;
  const row = (label: string) => surface.querySelector<HTMLButtonElement>(`section button[aria-label="${label}"]`)!;
  const place = surface.querySelector('[role="navigation"]')!;
  const has = (within: Element, label: string) => within.querySelector(`[aria-label="${label}"]`) !== null;
  const figure = (within: Element, label: string) => within.querySelector(`[aria-label="${label}"]`)?.textContent;
  return { place, row, has, figure, opened };
};

it("counts on Menu the unread Feed and the new steps and the reminder its rows show", () => {
  const { place, row, has } = drawMenuWith({ feedUnread: 2, newSteps: 3, remind: true });
  expect(has(place, words.unreadUpdates(6))).toBe(true);
  expect(has(row(words.events.feed), words.unreadFeedEvents(2))).toBe(true);
  expect(has(row(words.achievements.title), words.achievements.newSteps(3))).toBe(true);
  expect(has(row(words.settingsWord), words.alertSettings.reminder)).toBe(true);
});

it.each([true, false])("counts one on Menu and on Settings for the reminder alone: %s", (remind) => {
  const { place, row, figure } = drawMenuWith({ feedUnread: 0, newSteps: 0, remind });
  expect(figure(place, words.unreadUpdates(1))).toBe(remind ? "1" : undefined);
  expect(figure(row(words.settingsWord), words.alertSettings.reminder)).toBe(remind ? "1" : undefined);
});

it("opens the Season from Menu even when it also has a shortcut", () => {
  const { row, opened } = drawMenuWith({ feedUnread: 0, newSteps: 0, remind: false });
  row(words.seasonWord).click();
  expect(opened).toEqual(["season"]);
});

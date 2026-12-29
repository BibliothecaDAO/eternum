import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, expect, it } from "vitest";

import { HOW_TO_PLAY_BY_MODE } from "@/shell/community";
import { drawPart } from "@/testing/drawn-part";
import { installLabGame } from "@/testing/frontier/fixture-game";
import { InGame } from "@/testing/in-game";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { MENU_LIST_WIDTH } from "./menu-page";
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

const drawMenuWith = (waiting: Waiting, owner = true) => {
  giveTestPageAnInterfaceSurface();
  const opened: (string | null)[] = [];
  const state = {
    ...waiting,
    form: "desktop",
    desktop: true,
    openSurface: (key: string | null) => opened.push(key),
    shop: owner,
  } as const;
  let drawn: ReturnType<typeof drawPart>;
  let path: string;
  const Drawn = () => {
    path = useLocation().pathname;
    const places = usePlaceViews({ ...state, surface: "menu", chatUnread: 0 });
    const list = useMenuView({ ...state, buttons: places, achievements: owner });
    drawn ??= drawPart(LOOK, column([placeDoors(LOOK, places), list(LOOK, MENU_LIST_WIDTH, 600)]));
    return null;
  };
  const root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <MemoryRouter initialEntries={["/g/0x1ab9/1/map"]}>
        <InGame store={installLabGame("frontier", false)}>
          <Drawn />
        </InGame>
      </MemoryRouter>,
    ),
  );
  clear = () => {
    act(() => root.unmount());
    drawn.clear();
  };
  const { surface } = drawn!;
  const row = (label: string) => surface.querySelector<HTMLButtonElement>(`section button[aria-label="${label}"]`)!;
  const place = surface.querySelector('[role="navigation"]')!;
  const has = (within: Element, label: string) => within.querySelector(`[aria-label="${label}"]`) !== null;
  const figure = (within: Element, label: string) => within.querySelector(`[aria-label="${label}"]`)?.textContent;
  return { surface, place, row, has, figure, opened, path: () => path };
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

it("opens the Season from its own button and leaves it out of Menu", () => {
  const { place, row, opened } = drawMenuWith({ feedUnread: 0, newSteps: 0, remind: false });
  expect(row(words.seasonWord)).toBeNull();
  place.querySelector<HTMLButtonElement>('[data-place-key="season"]')!.click();
  expect(opened).toEqual(["season"]);
});

it("keeps the external guide and exit on the shortest menu", () => {
  const { surface, row, path } = drawMenuWith({ feedUnread: 0, newSteps: 0, remind: false }, false);
  expect([...surface.querySelectorAll("[data-menu-tile]")].map((tile) => tile.getAttribute("aria-label"))).toEqual([
    words.events.feed,
    words.settingsWord,
  ]);
  const guide = surface.querySelector<HTMLAnchorElement>(`a[aria-label="${words.profile.guide}"]`)!;
  expect([guide.getAttribute("href"), guide.target, guide.rel]).toEqual([
    HOW_TO_PLAY_BY_MODE.frontier,
    "_blank",
    "noopener noreferrer",
  ]);
  const leave = row(words.settings.leaveGame);
  expect([guide.textContent, leave.textContent]).toEqual([words.profile.guide, words.settings.leaveGame]);
  expect(path()).toBe("/g/0x1ab9/1/map");
  act(() => leave.click());
  expect(path()).toBe("/");
});

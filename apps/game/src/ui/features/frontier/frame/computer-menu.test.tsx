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
  const state = { ...waiting, form: "desktop", desktop: true, openSurface: () => {}, shop: true } as const;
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
  const row = (label: string) => surface.querySelector(`section button[aria-label="${label}"]`)!;
  const place = surface.querySelector('[role="navigation"]')!;
  const has = (within: Element, label: string) => within.querySelector(`[aria-label="${label}"]`) !== null;
  return { place, row, has };
};

it("counts on Menu the unread Feed and the new steps its rows show, before the reminder's dot", () => {
  const { place, row, has } = drawMenuWith({ feedUnread: 2, newSteps: 3, remind: true });
  expect(has(place, words.unreadUpdates(5))).toBe(true);
  expect(has(place, words.alertSettings.reminder)).toBe(false);
  expect(has(row(words.events.feed), words.unreadFeedEvents(2))).toBe(true);
  expect(has(row(words.achievements.title), words.achievements.newSteps(3))).toBe(true);
  expect(has(row(words.settingsWord), words.alertSettings.reminder)).toBe(true);
});

it.each([true, false])("marks Menu and Settings with the reminder's dot when nothing is counted: %s", (remind) => {
  const { place, row, has } = drawMenuWith({ feedUnread: 0, newSteps: 0, remind });
  expect(has(place, words.alertSettings.reminder)).toBe(remind);
  expect(has(row(words.settingsWord), words.alertSettings.reminder)).toBe(remind);
});

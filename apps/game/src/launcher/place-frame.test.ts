import { beforeEach, expect, it } from "vitest";

import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { WAYS } from "@/testing/place-ways";
import { stoodAt } from "@/testing/stood-at";
import { APP_LOOK } from "@/three/ui/ui-look";
import { stack } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { placeOnBar, STACK_GAP } from "./place-frame";
import { HOME_PATH } from "./places-route";

beforeEach(giveTestPageAnInterfaceSurface);

const SCREENS = [
  { width: 360, height: 740, phone: true },
  { width: 1440, height: 900, phone: false },
];

it.each(SCREENS)("leads home from the middle of the bar of every place, at $width wide", (screen) => {
  const { surface, clear } = drawPart(
    APP_LOOK,
    placeOnBar({ ways: WAYS, purse: null, chosen: WAYS.doors.shop.href, body: () => [] }, screen),
  );
  const links = nonEmpty([...surface.querySelectorAll<HTMLElement>('[role="navigation"] a')]);
  const home = links.find(({ textContent }) => textContent === words.launcherVictory.home)!;
  WAYS.follow.mockClear();
  home.click();
  expect(WAYS.follow.mock.calls).toEqual([[HOME_PATH]]);
  expect(links.map(({ textContent }) => textContent)).not.toContain(words.app.play);
  clear();
});

it.each(SCREENS)("stands a place's panel right above the tile that leads home, at $width wide", (screen) => {
  const { surface, clear } = drawPart(
    APP_LOOK,
    placeOnBar(
      {
        ways: WAYS,
        purse: null,
        body: ({ top, foot }) => [
          stack([], {
            width: screen.width,
            height: foot - top,
            offset: [0, top],
            element: { tag: "section", label: "Panel" },
          }),
        ],
      },
      screen,
    ),
  );
  const links = [...surface.querySelectorAll<HTMLElement>('[role="navigation"] a')];
  const home = links.find(({ textContent }) => textContent === words.launcherVictory.home)!;
  const panel = surface.querySelector<HTMLElement>('[aria-label="Panel"]')!;
  expect(stoodAt(home).top - stoodAt(panel).foot).toBe(STACK_GAP);
  clear();
});

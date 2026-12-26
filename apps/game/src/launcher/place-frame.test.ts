import { beforeEach, expect, it } from "vitest";

import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { WAYS } from "@/testing/place-ways";
import { APP_LOOK } from "@/three/ui/ui-look";
import { words } from "@/ui/design-system/kit/words";

import { placeOnBar } from "./place-frame";
import { HOME_PATH } from "./places-route";

beforeEach(giveTestPageAnInterfaceSurface);

it.each([
  { width: 360, height: 740, phone: true },
  { width: 1440, height: 900, phone: false },
])("leads home from the middle of the bar of every place, at $width wide", (screen) => {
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

import { sharedWords } from "@bibliothecadao/types";
import { beforeAll, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { bigTitle } from "@/three/ui/ui-kit";
import { sizeWithin, UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { placeFrame } from "./place-frame";

beforeAll(giveTestPageAnInterfaceSurface);

const PURSE = { lords: "99.9K", fragments: "99.9K" };
const FRAGMENTS_SAID = `${PURSE.fragments} ${sharedWords.fragments.other}, ${words.app.shop}`;
const PLACES = [
  { title: words.app.shop, buysHere: true },
  { title: words.hall.title },
  { title: words.app.season },
  { title: words.launcherHome.skins },
  { title: words.launcherHome.games },
];
const SCREENS = [
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 1280, height: 720, phone: false },
];

const everyBox = (at: UiPlaced): UiPlaced[] => [at, ...at.children.flatMap(everyBox)];

const headOf = (place: (typeof PLACES)[number], screen: (typeof SCREENS)[number]): UiPlaced[] => {
  const frame = placeFrame({ ...place, purse: PURSE, open: () => {}, body: column([]) }, screen);
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  return everyBox(layout.place(frame, 0, 0, screen.width, screen.height));
};

it.each(SCREENS.flatMap((screen) => PLACES.map((place) => ({ screen, place, title: place.title }))))(
  "writes $title whole at $screen.width wide, however full the purse",
  ({ screen, place }) => {
    const title = headOf(place, screen).find(({ node }) => node.element?.tag === "h1")!;
    const whole = sizeWithin(bigTitle(place.title, { barWidth: screen.width }), screen.width).width;
    expect(title.width).toBeGreaterThanOrEqual(whole);
    expect(title.x + title.width).toBeLessThanOrEqual(screen.width);
  },
);

it("shows the purse on a phone only where the player buys, and everywhere on a computer", () => {
  const withPurse = (screen: (typeof SCREENS)[number]) =>
    PLACES.filter((place) => headOf(place, screen).some(({ node }) => node.element?.label === FRAGMENTS_SAID)).map(
      ({ title }) => title,
    );
  expect(withPurse(SCREENS[0]!)).toEqual([words.app.shop]);
  expect(withPurse(SCREENS[2]!)).toEqual(PLACES.map(({ title }) => title));
});

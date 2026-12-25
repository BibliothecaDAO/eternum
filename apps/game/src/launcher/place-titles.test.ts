import { aspects, sharedWords } from "@bibliothecadao/types";
import { beforeAll, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { WAYS } from "@/testing/place-ways";
import { measureWithServedLetters } from "@/testing/served-letters";
import type { PlaceScreen } from "@/three/launcher/place";
import { bigTitle } from "@/three/ui/ui-kit";
import { column, stack, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { placeFrame, placeUnderHead } from "./place-frame";
import { PLACE_TITLES } from "./place-titles";
import type { PlaceName } from "./standing";
import { waitScreen } from "./wait-screen";

beforeAll(() => {
  giveTestPageAnInterfaceSurface();
  measureWithServedLetters();
});

const PURSE = { lords: "99.9K", fragments: "99.9K" };
const SCREENS: PlaceScreen[] = [
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 1280, height: 720, phone: false },
];
const PLACES = Object.keys(PLACE_TITLES) as PlaceName[];
const SHOWN_IN_LARGE = [
  ...Object.values(sharedWords.gameModeNames),
  ...aspects.map(({ name }) => name),
  words.seasonNamed(20),
  words.fightResult.victory,
];

const expectWhole = (screen: PlaceScreen, title: string, drawn: UiBox) => {
  const written = laidOutLines(drawn, screen.width).flatMap(({ lines }) => lines);
  expect(written.join(" ").toLowerCase()).toContain(title.toLowerCase());
};

it.each(SCREENS)("writes every place's title whole at $width wide, waiting and at its head", (screen) => {
  for (const place of PLACES) {
    const title = PLACE_TITLES[place];
    expectWhole(
      screen,
      title,
      waitScreen({ name: place, isLong: true, percent: 50, underWindow: false, back: () => {}, failed: null }, screen),
    );
    expectWhole(screen, title, placeUnderHead({ title, ways: WAYS, purse: PURSE, body: () => [] }, screen));
    expectWhole(screen, title, placeFrame({ title, purse: PURSE, open: () => {}, body: column([]) }, screen));
  }
  for (const title of SHOWN_IN_LARGE)
    expectWhole(screen, title, stack([bigTitle(title, { phone: screen.phone, tint: "gold" })], screen));
});

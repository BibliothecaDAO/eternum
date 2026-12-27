import { aspects, sharedWords } from "@bibliothecadao/types";
import { beforeAll, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { nonEmpty } from "@/testing/non-empty";
import { measureWithServedLetters } from "@/testing/served-letters";
import type { PlaceScreen } from "@/three/launcher/place";
import { bigTitle } from "@/three/ui/ui-kit";
import { stack } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

beforeAll(() => {
  giveTestPageAnInterfaceSurface();
  measureWithServedLetters();
});

const SCREENS: PlaceScreen[] = [
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 1280, height: 720, phone: false },
];
const SHOWN_IN_LARGE = [
  ...Object.values(sharedWords.gameModeNames),
  ...aspects.map(({ name }) => name),
  words.seasonNamed(20),
  words.fightResult.victory,
];

it.each(SCREENS)("writes every big title whole at $width wide", (screen) => {
  for (const title of nonEmpty(SHOWN_IN_LARGE)) {
    const drawn = stack([bigTitle(title, { phone: screen.phone, tint: "gold" })], screen);
    const written = laidOutLines(drawn, screen.width).flatMap(({ lines }) => lines);
    expect(written.join(" ").toLowerCase()).toContain(title.toLowerCase());
  }
});

import type { PlaceScreen } from "@/three/launcher/place";
import type { TowerFoot } from "@/three/launcher/season";

import { placeMeasures } from "../place-frame";

export const TOWERS_FRAME = {
  air: 8,
  overTowers: 10,
  desktop: { pane: 430, side: 24, pad: [16, 16, 16, 16], foot: 26, nameUnder: 6 },
  phone: { side: 4, nameUnder: 3 },
} as const;
const NAME_ROOM = 76;
const MOST_APART = 170;

export const towersLayout = ({ phone }: PlaceScreen) => (phone ? "phone" : "desktop");

export const towersSides = (screen: PlaceScreen): { left: number; right: number } => {
  const { width, phone } = screen;
  const { side } = placeMeasures(phone);
  const left = side + TOWERS_FRAME[towersLayout(screen)].side;
  const { pane, side: besidePane } = TOWERS_FRAME.desktop;
  return { left, right: phone ? width - left : width - side - pane - besidePane };
};

export const towersApart = (feet: readonly TowerFoot[]): number | null =>
  feet.length > 1 ? Math.min(MOST_APART, feet[1]!.x - feet[0]!.x) : null;

export const namesSpread = (apart: number, count: number, phone: boolean) => {
  const width = Math.max(apart, phone ? NAME_ROOM : 0);
  return {
    width,
    leftOf: (x: number, index: number): number => x - width / 2 + (index - (count - 1) / 2) * (width - apart),
  };
};

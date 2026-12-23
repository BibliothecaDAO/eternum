import type { UiRendered } from "../ui/ui-tile";
import set from "./kit-set.json";

const picture = (name: string): string => `/images/kit/${name}.webp`;
const bothOf = ([first, last]: readonly number[]): readonly [number, number] => [first!, last!];

export const WINDOW_PANEL: UiRendered = {
  url: picture("panel-rest"),
  mask: picture("panel-mask"),
  face: set.panel.face,
  ends: bothOf(set.panel.ends),
  nine: { tops: bothOf(set.panel.nine.tops), pixels: set.panel.nine.pixels },
};
export const WINDOW_CLEAR = set.panel.clear;

const closeIn = (state: "rest" | "hover" | "pressed"): UiRendered => ({
  url: picture(`close-${state}`),
  mask: picture("close-mask"),
  face: set.close.face,
  ends: bothOf(set.close.ends),
});

export const CLOSE_PLATE = {
  rest: closeIn("rest"),
  pointed: closeIn("hover"),
  pressed: closeIn("pressed"),
  wideness: set.close.face.width / set.close.face.height,
};

export const COINS_PICTURE = picture("coins");

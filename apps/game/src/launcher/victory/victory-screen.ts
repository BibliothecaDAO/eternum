import { compactIconUrl, iconUrl } from "@/ui/design-system/icon-meaning";
import type { PlaceScreen } from "@/three/launcher/place";
import { sizeWithin } from "@/three/ui/ui-layout";
import { bigButton, bigTitle, button, figure, outlined, shade, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { placeHead, type PlaceDoors } from "../place-frame";
import { failurePlate, type PlaceFailure } from "../place-failure";

export interface VictoryFacts {
  title: string;
  line: string | null;
  figures: readonly { value: string; caption: string }[];
  failure: PlaceFailure | null;
  playAgain: () => void;
  home: () => void;
  results: (() => void) | null;
  share: (() => void) | null;
}

const FIGURE = { least: 84, side: 10, height: 60 };
const EDGE = { phone: 12, desktop: 20 };

const pointsPlate = ({ value, caption }: VictoryFacts["figures"][number]): UiBox => {
  const plate = figure({ key: caption, height: FIGURE.height, value, caption, size: "small", well: true });
  return { ...plate, width: Math.max(FIGURE.least, sizeWithin(plate, Infinity).width + 2 * FIGURE.side) };
};

export const victoryScreen = (facts: VictoryFacts, ways: PlaceDoors, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { title, line, figures, failure, playAgain, home, results, share } = facts;
  const edge = EDGE[phone ? "phone" : "desktop"];
  const head = column(
    [
      bigTitle(title, { phone, tint: "gold" }),
      line !== null &&
        text(line, outlined(TYPE.body), TONE.ink, {
          align: "center",
          element: { tag: "p", attributes: { role: "status" } },
        }),
      figures.length > 0 && row(figures.map(pointsPlate), { gap: 8 }),
      failure && failurePlate(failure),
    ],
    { gap: 8, align: "center" },
  );
  const foot = column(
    [
      bigButton({ word: words.launcherVictory.playAgain, press: playAgain }, screen),
      row(
        [
          button(words.launcherVictory.home, home, { iconUrl: compactIconUrl("realm") }),
          results && button(words.app.results, results, { iconUrl: iconUrl("leaderboard") }),
          share && button(words.share.share, share, { iconUrl: iconUrl("share") }),
        ],
        { gap: 8 },
      ),
    ],
    { gap: 12, align: "center" },
  );
  return stack(
    [
      shade(width, 260, "top", 0.5),
      stack([shade(width, 240, "foot", 0.65)], { width, height, align: "end", silent: true }),
      !phone && placeHead({ ways, purse: null }, screen),
      stack([head], { width, pad: [phone ? 48 : 40, edge, 0, edge], justify: "center" }),
      stack([foot], {
        width,
        height,
        pad: [0, 0, edge, 0],
        align: "end",
        justify: "center",
      }),
    ],
    { width, height },
  );
};

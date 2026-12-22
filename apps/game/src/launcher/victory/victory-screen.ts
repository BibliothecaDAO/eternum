import type { PlaceScreen } from "@/three/launcher/place";
import { button, figure, plate, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { goldPlate } from "../gold-plate";
import { bigTitle, outlined, shade } from "../place-dressing";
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

const FIGURE = { width: 132, height: 60 };
const EDGE = { phone: 12, desktop: 20 };

export const victoryScreen = (facts: VictoryFacts, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { title, line, figures, failure, playAgain, home, results, share } = facts;
  const head = column(
    [
      bigTitle(title, { phone, tint: "gold" }),
      line !== null &&
        text(line, outlined(TYPE.heading), TONE.ink, {
          align: "center",
          element: { tag: "p", attributes: { role: "status" } },
        }),
      figures.length > 0 &&
        row(
          figures.map(({ value, caption }) =>
            plate(figure({ key: caption, ...FIGURE, value, caption, size: "small" }), { face: "strip" }),
          ),
          { gap: 8 },
        ),
      failure && failurePlate(failure),
    ],
    { gap: 8, align: "center" },
  );
  const foot = column(
    [
      goldPlate({ word: words.launcherVictory.playAgain, press: playAgain }, screen),
      row(
        [
          button(words.launcherVictory.home, home, { iconUrl: iconUrl("realm") }),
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
      stack([head], { width, pad: [phone ? 48 : 40, 0, 0, 0], justify: "center" }),
      stack([foot], {
        width,
        height,
        pad: [0, 0, EDGE[phone ? "phone" : "desktop"], 0],
        align: "end",
        justify: "center",
      }),
    ],
    { width, height },
  );
};

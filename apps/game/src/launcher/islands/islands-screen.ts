import { sharedWords } from "@bibliothecadao/types";

import { type Island, islandSignAt } from "@/three/launcher/island-ports";
import type { PlaceScreen } from "@/three/launcher/place";
import { bigButton, button, plate, tabs, TONE, TYPE } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { AGE_LOCKUP, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { failurePlate, type PlaceFailure } from "../place-failure";
import { placeFrame } from "../place-frame";
import type { Purse } from "../use-purse";

export interface IslandSign {
  line: string;
  open: boolean;
}

interface IslandEntry {
  word: string;
  note: string;
  press: () => void;
}

export interface IslandsFacts {
  signs: Readonly<Record<Island, IslandSign>>;
  chosen: Island;
  choose: (island: Island) => void;
  games: { choices: readonly { key: string; label: string }[]; chosen: string; choose: (key: string) => void } | null;
  enter: IslandEntry | null;
  results: IslandEntry | null;
  failure: PlaceFailure | null;
  purse: Purse | null;
  open: (path: string) => void;
}

const FAR_TO_NEAR = ["eternum", "blitz", "frontier"] as const satisfies readonly Island[];
const SIGN = { height: 60, crest: 46 };
const FOOT = 24;
const CORNER = 12;

const islandSign = (island: Island, { signs, chosen, choose }: IslandsFacts, screen: PlaceScreen): UiBox => {
  const { line, open } = signs[island];
  const name = sharedWords.gameModeNames[island];
  const sign = plate(
    row(
      [
        image(AGE_LOCKUP[island], SIGN.crest, { grey: !open, opacity: open ? 1 : 0.6 }),
        column([
          text(name, TYPE.heading, open ? TONE.gold : TONE.muted, { lines: 1 }),
          text(line, TYPE.label, open ? TONE.ink : TONE.muted, { lines: 1 }),
        ]),
      ],
      {
        key: island,
        height: SIGN.height,
        gap: 8,
        pad: [0, 16, 0, 12],
        align: "center",
        element: open
          ? {
              tag: "button",
              label: `${name}, ${line}`,
              voice: "click",
              attributes: { "aria-pressed": String(chosen === island) },
              press: () => choose(island),
            }
          : { tag: "section", label: name },
      },
    ),
    { chosen: open && chosen === island },
  );
  const [x, y] = islandSignAt(island, screen);
  return { ...sign, offset: [x - sizeWithin(sign, screen.width).width / 2, y - SIGN.height / 2] };
};

export const islandsScreen = (facts: IslandsFacts, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { games, enter, results, failure } = facts;
  const lastResults =
    results && button(`${results.note} · ${results.word}`, results.press, { iconUrl: iconUrl("victory") });
  const foot = column(
    [
      failure && failurePlate(failure),
      games && plate(tabs({ label: sharedWords.gameModeNames.frontier, ...games, face: "boxed" })),
      row([enter && bigButton(enter, screen), !phone && lastResults], { gap: 12, align: "center" }),
    ],
    { gap: 12, align: "center" },
  );
  return placeFrame(
    {
      title: words.launcherHome.games,
      purse: phone ? null : facts.purse,
      open: facts.open,
      body: stack(
        [
          ...FAR_TO_NEAR.map((island) => islandSign(island, facts, screen)),
          phone && lastResults && stack([lastResults], { width, pad: [CORNER, CORNER, 0, 0], justify: "end" }),
          stack([foot], { width, height, pad: [0, 0, FOOT, 0], align: "end", justify: "center" }),
        ],
        { width, height },
      ),
    },
    screen,
  );
};

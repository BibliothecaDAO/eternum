import { sharedWords } from "@bibliothecadao/types";

import { type Island, islandSignAt } from "@/three/launcher/island-ports";
import type { PlaceScreen } from "@/three/launcher/place";
import { plate, tabs, TONE, TYPE } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { AGE_LOCKUP } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { failurePlate, type PlaceFailure } from "../place-failure";
import { placeFrame } from "../place-frame";
import type { Purse } from "../use-purse";

export interface IslandSign {
  line: string;
  open: boolean;
}

export interface IslandsFacts {
  signs: Readonly<Record<Island, IslandSign>>;
  chosen: Island;
  choose: (island: Island) => void;
  games: { choices: readonly { key: string; label: string }[]; chosen: string; choose: (key: string) => void } | null;
  enter: { word: string; note: string; press: () => void } | null;
  failure: PlaceFailure | null;
  purse: Purse | null;
  open: (path: string) => void;
}

const FAR_TO_NEAR = ["eternum", "blitz", "frontier"] as const satisfies readonly Island[];
const SIGN = { height: 60, crest: 46 };
const ENTER = { phone: 262, desktop: 320, height: 72 };
const FOOT = 24;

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

const enterPlate = ({ word, note, press }: NonNullable<IslandsFacts["enter"]>, phone: boolean): UiBox =>
  plate(
    stack(
      [
        column(
          [
            text(word.toUpperCase(), TYPE.title, TONE.ink, { lines: 1 }),
            text(note, TYPE.label, TONE.ink, { lines: 1 }),
          ],
          { align: "center" },
        ),
      ],
      {
        width: phone ? ENTER.phone : ENTER.desktop,
        height: ENTER.height,
        align: "center",
        justify: "center",
        element: { tag: "button", label: `${word}, ${note}`, voice: "click", press },
      },
    ),
    { face: "gold" },
  );

export const islandsScreen = (facts: IslandsFacts, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { games, enter, failure } = facts;
  const foot = column(
    [
      failure && failurePlate(failure),
      games && plate(tabs({ label: sharedWords.gameModeNames.frontier, ...games, face: "boxed" })),
      enter && enterPlate(enter, phone),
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
          stack([foot], { width, height, pad: [0, 0, FOOT, 0], align: "end", justify: "center" }),
        ],
        { width, height },
      ),
    },
    screen,
  );
};

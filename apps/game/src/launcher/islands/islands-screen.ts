import { sharedWords } from "@bibliothecadao/types";

import type { Island } from "@/three/launcher/island-ports";
import type { IslandsPlace } from "@/three/launcher/islands";
import type { PlaceScreen } from "@/three/launcher/place";
import { bigButton, button, card, tabs } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, row, stack, type UiBox } from "@/three/ui/ui-node";
import { AGE_EMBLEM, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { failurePlate, type PlaceFailure } from "../place-failure";
import { placeFrame } from "../place-frame";
import type { Purse } from "../use-purse";

export interface IslandSign {
  line: string;
  open: boolean;
}

export const CLOSED: IslandSign = { line: words.launcherIslands.notOpenYet, open: false };

interface IslandEntry {
  word: string;
  note: string;
  href?: string;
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
const FOOT = 24;
const CORNER = 12;
const EDGE = 8;
const HEAD = 64;

const islandSign = (
  island: Island,
  { signs, chosen, choose }: IslandsFacts,
  screen: PlaceScreen,
  signAt: IslandsPlace["signAt"],
  lowest: number,
): UiBox => {
  const { line, open } = signs[island];
  const name = sharedWords.gameModeNames[island];
  const sign = card({
    key: island,
    pictureAt: "plaque",
    pictureUrl: AGE_EMBLEM[island],
    title: name,
    line,
    label: open ? `${name}, ${line}` : undefined,
    state: open ? "plain" : "locked",
    chosen: open && chosen === island,
    press: open ? () => choose(island) : undefined,
  });
  const size = sizeWithin(sign, screen.width);
  const [x, y] = signAt(island, screen);
  const across = Math.min(Math.max(x - size.width / 2, EDGE), screen.width - size.width - EDGE);
  return { ...sign, offset: [across, Math.min(y - size.height / 2, lowest - size.height)] };
};

export const islandsScreen = (facts: IslandsFacts, screen: PlaceScreen, signAt: IslandsPlace["signAt"]): UiBox => {
  const { width, height, phone } = screen;
  const { games, enter, results, failure } = facts;
  const lastResults =
    results && button(`${results.note} · ${results.word}`, results.press, { iconUrl: iconUrl("victory") });
  const foot = column(
    [
      failure && failurePlate(failure),
      games && tabs({ label: sharedWords.gameModeNames.frontier, ...games, face: "boxed" }),
      row([enter && bigButton(enter, screen), !phone && lastResults], { gap: 12, align: "center" }),
    ],
    { gap: 12, align: "center" },
  );
  const lowest = height - FOOT - sizeWithin(foot, width).height - EDGE;
  return placeFrame(
    {
      title: words.launcherHome.games,
      purse: facts.purse,
      open: facts.open,
      body: stack(
        [
          ...FAR_TO_NEAR.map((island) => islandSign(island, facts, screen, signAt, lowest)),
          phone && lastResults && stack([lastResults], { width, pad: [HEAD, CORNER, 0, 0], justify: "end" }),
          stack([foot], { width, height, pad: [0, 0, FOOT, 0], align: "end", justify: "center" }),
        ],
        { width, height },
      ),
    },
    screen,
  );
};

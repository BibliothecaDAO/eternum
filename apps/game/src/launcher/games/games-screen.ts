import { type GameModeName, sharedWords } from "@bibliothecadao/types";

import type { GamesPlace } from "@/three/launcher/games";
import type { PlaceScreen } from "@/three/launcher/place";
import { appLook, bigButton, loadingRows, outlined, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { failurePlate, type PlaceFailure } from "../place-failure";
import { type PlaceDoors, placeOnBar } from "../place-frame";
import { shareBar } from "../share-bar";
import type { Purse } from "../use-purse";

export interface GameDoor {
  word: string;
  note?: string;
  href?: string;
  press: (() => void) | null;
}

export interface OpenGame {
  key: string;
  name: string;
  state?: string;
  sign: string;
  isOpen: boolean;
  entry: GameDoor | null;
}

export type GamesByMode = Readonly<Record<GameModeName, readonly OpenGame[]>>;

export interface GamesFacts {
  games: GamesByMode | null;
  picked: OpenGame | null;
  pick: (key: string) => void;
  percentEntered: number | null;
  failure: PlaceFailure | null;
  purse: Purse | null;
  ways: PlaceDoors;
}

export interface GamesAtTheGates extends GamesFacts {
  hasLanded: boolean;
}

type SignAt = GamesPlace["signAt"];

export const GAMES_IN_ORDER = ["frontier", "blitz", "eternum"] as const satisfies readonly GameModeName[];

const SIDE_GAMES = ["blitz", "eternum"] as const satisfies readonly GameModeName[];

const EDGE = 8;
const ENTER_GAP = 8;
const FAILURE_WIDTH = 350;
const SIGN = {
  lead: { phone: { size: 19 }, desktop: { size: 21 }, pad: [6, 20, 8, 20] },
  beside: { phone: { size: 12, line: 14 }, desktop: {}, pad: [4, 12, 4, 12] },
} as const;
const CHOICE = { width: { phone: 320, desktop: 380 }, name: { size: 17, line: 20 } } as const;

const within = (at: number, size: number, least: number, most: number): number =>
  Math.max(least, Math.min(at, most - size));

interface Room {
  width: number;
  top: number;
  foot: number;
}

const standAt = (node: UiBox, [x, y]: readonly [number, number], { width, top: highest, foot }: Room): UiBox => {
  const size = sizeWithin(node, width);
  const left = within(x - size.width / 2, size.width, EDGE, width - EDGE);
  const top = within(y - size.height / 2, size.height, highest, foot);
  return { ...node, offset: [left, top] };
};

const gamesIn = (games: GamesByMode): OpenGame[] => GAMES_IN_ORDER.flatMap((mode) => games[mode]);

const signOf = (mode: GameModeName, game: OpenGame | undefined, { phone }: PlaceScreen, press?: () => void): UiBox => {
  const look = appLook();
  const size = phone ? "phone" : "desktop";
  const isLead = mode === "frontier" && game !== undefined;
  const { pad, [size]: letters } = isLead ? SIGN.lead : SIGN.beside;
  const style = isLead ? look.type.heading : look.type.labelStrong;
  const line = game?.sign ?? words.launcherGames.closed;
  return panel({
    key: `sign-${mode}`,
    face: "button",
    edge: "gold",
    pad,
    press,
    voice: "click",
    label: `${sharedWords.gameModeNames[mode]}, ${line}`,
    body: [
      text(line, { ...style, ...letters }, isLead ? look.tone.gold : game ? look.tone.ink : look.tone.muted, {
        lines: 1,
      }),
    ],
  });
};

const spokenAs = ({ name, state }: OpenGame): string => [name, state].filter(Boolean).join(", ");

const choiceSign = (
  all: readonly OpenGame[],
  picked: OpenGame,
  { pick }: GamesFacts,
  { phone }: PlaceScreen,
): UiBox => {
  const at = all.indexOf(picked);
  const stepBy = (step: number) => {
    const game = all[(at + step + all.length) % all.length]!;
    return { label: spokenAs(game), press: () => pick(game.key) };
  };
  const look = appLook();
  return panel({
    key: "sign-choice",
    face: "button",
    edge: "gold",
    pad: [4, 4, 4, 4],
    width: CHOICE.width[phone ? "phone" : "desktop"],
    steps: { left: stepBy(-1), right: stepBy(1) },
    body: [
      text(picked.name, { ...look.type.heading, ...CHOICE.name }, look.tone.ink, { lines: 1 }),
      picked.state && text(picked.state, look.type.label, look.tone.ink, { lines: 1 }),
    ],
  });
};

const middleSign = (games: GamesByMode, facts: GamesFacts, screen: PlaceScreen): UiBox => {
  const all = gamesIn(games);
  const { picked } = facts;
  return picked && all.length > 1
    ? choiceSign(all, picked, facts, screen)
    : signOf("frontier", games.frontier[0], screen);
};

const sideSign = (mode: GameModeName, games: GamesByMode, { pick }: GamesFacts, screen: PlaceScreen): UiBox => {
  const [game] = games[mode];
  return signOf(mode, game, screen, game && (() => pick(game.key)));
};

const underTheSign = ({ picked, percentEntered }: GamesFacts, screen: PlaceScreen): UiBox | null => {
  if (percentEntered !== null)
    return column(
      [
        text(words.doorway.entering, outlined(screen.phone ? TYPE.label : TYPE.strong), TONE.gold, {
          lines: 1,
          element: { tag: "span", attributes: { role: "status" } },
        }),
        shareBar(words.doorway.entering, percentEntered),
      ],
      { key: "entering", gap: ENTER_GAP, align: "center" },
    );
  if (!picked) return null;
  const { entry } = picked;
  return { ...bigButton(entry ?? { word: words.app.enter, press: null, disabled: true }, screen), key: "enter" };
};

const middleOf = (facts: GamesFacts, screen: PlaceScreen, signAt: SignAt, room: Room): UiBox => {
  const sign = facts.games && middleSign(facts.games, facts, screen);
  const under = underTheSign(facts, screen);
  const middle = column([sign, under], { key: "middle", gap: ENTER_GAP, align: "center" });
  const [x, y] = signAt("frontier", screen);
  const hangs = sign && under ? ENTER_GAP + sizeWithin(under, room.width).height : 0;
  return standAt(middle, [x, y + hangs / 2], room);
};

const atTheGates = (facts: GamesFacts, screen: PlaceScreen, signAt: SignAt, room: Room): UiChildren => {
  const { games, failure, percentEntered } = facts;
  const middle = [room.width / 2, (room.top + room.foot) / 2] as const;
  const failed =
    failure &&
    column([failurePlate(failure)], { key: "failure", width: Math.min(FAILURE_WIDTH, room.width - 2 * EDGE) });
  if (games === null && percentEntered === null)
    return [standAt(failed ?? loadingRows(words.launcherHome.games, "ring"), middle, room)];
  const sides =
    games && SIDE_GAMES.map((mode) => standAt(sideSign(mode, games, facts, screen), signAt(mode, screen), room));
  return [
    ...(sides ?? []),
    middleOf(facts, screen, signAt, room),
    failed && standAt(failed, [room.width / 2, room.top], room),
  ];
};

export const gamesScreen = (facts: GamesAtTheGates, screen: PlaceScreen, signAt: SignAt): UiBox =>
  placeOnBar(
    {
      ways: facts.ways,
      purse: facts.purse,
      body: (room) => (facts.hasLanded ? atTheGates(facts, screen, signAt, { ...room, width: screen.width }) : []),
    },
    screen,
  );

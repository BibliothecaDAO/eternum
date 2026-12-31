import { type AspectId, aspectName, aspects, formatExact } from "@bibliothecadao/types";

import type { PlaceScreen } from "@/three/launcher/place";
import type { TowerFoot } from "@/three/launcher/season";
import type { RaceTowerEntry } from "@/three/race/race-towers";
import type { TowersRoom } from "@/three/launcher/season-stand";
import { appLook, bigTitle, kitOf, landmarkHeight, loadingRows, panel } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, stack, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { aspectMeaning } from "@/ui/design-system/icon-meaning";
import { type CountdownParts, words } from "@/ui/design-system/kit/words";

import type { GateInvite } from "../invite/invite-facts";
import type { PlaceFailure } from "../place-failure";
import { inTheMiddle, loadedUnseen, type PlaceDoors, placeMeasures, placeOnBar, type PlaceRoom } from "../place-frame";
import { headlineTop } from "../season/season-race-screen";
import { namesSpread, towersApart, TOWERS_FRAME, towersLayout, towersSides } from "../season/towers-frame";
import type { Purse } from "../use-purse";
import { launcherChatTop } from "../windows/chat-frame";
import { beforeLines, type LinesRoom } from "./before-lines";

export interface BeforeFacts {
  title: string;
  opens: string | null;
  registered: string | null;
  countdown: { label: string; left: CountdownParts } | null;
  chosen: AspectId | null;
  own: AspectId | null;
  members: ((aspect: AspectId) => number) | null;
  refusal: string | null;
  friendTicket: string | null;
  invite: GateInvite | null;
  isLinkUnknown: boolean;
  failure: PlaceFailure | null;
  lead: { word: string; note?: string; href?: string; press: (() => void) | null; disabled?: boolean };
  hasPrizes: boolean;
  hasCodes: boolean;
  towers: readonly RaceTowerEntry[];
  finishHeight: number;
  arePrizesOpen: boolean;
  rehearsals: readonly { key: string; word: string; press: (() => void) | null }[];
}

export interface BeforeDoors {
  pick: (aspect: AspectId) => void;
  togglePrizes: () => void;
  askCode: () => void;
  follow: (path: string) => void;
}

interface BeforeStand {
  ways: PlaceDoors;
  purse: Purse | null;
  hasLanded: boolean;
  isChatOpen: boolean;
  goneUnits: number;
  feetIn: (room: TowersRoom) => readonly TowerFoot[];
}

const UNITS = ["days", "hours", "minutes", "seconds"] as const satisfies readonly (keyof CountdownParts)[];
const PANE = {
  desktop: { above: 10, pad: TOWERS_FRAME.desktop.pad },
  phone: { pad: [10, 12, 8, 12] },
} as const;
const BESIDE_SCROLL = { desktop: 10, phone: 6 } as const;
const SHORT_ROOM = 520;
const { air: AIR, overTowers: OVER_TOWERS } = TOWERS_FRAME;

const clockOf = ({ label, left }: NonNullable<BeforeFacts["countdown"]>, goneUnits: number) => ({
  label,
  parts: UNITS.map((unit, place) => ({
    figure: left[unit],
    unit: words.countdown.units[unit],
    gone: Math.min(1, Math.max(0, goneUnits - place)),
  })).filter(({ gone }) => gone < 1),
});

const headOf = (
  { title, countdown, opens, registered }: BeforeFacts,
  goneUnits: number,
  { width, phone, isShort }: LinesRoom,
): UiBox =>
  bigTitle(title, {
    over: "land",
    width,
    phone,
    clock: countdown ? clockOf(countdown, goneUnits) : undefined,
    under: [opens, isShort ? null : registered].filter((line) => line !== null),
  });

const paneWidthIn = (screen: PlaceScreen): number =>
  screen.phone ? screen.width - placeMeasures(true).side * 2 : TOWERS_FRAME.desktop.pane;

const paneIn = (
  facts: BeforeFacts,
  doors: BeforeDoors,
  screen: PlaceScreen,
  isShort: boolean,
  maxHeight?: number,
): UiBox => {
  const layout = towersLayout(screen);
  const { pad } = PANE[layout];
  const width = paneWidthIn(screen);
  const inside = width - pad[1] - pad[3] - BESIDE_SCROLL[layout];
  const { told, pinned } = beforeLines(facts, doors, { width: inside, phone: screen.phone, isShort });
  const pinnedHeight = pinned ? sizeWithin(pinned, inside).height : 0;
  const scrolled =
    maxHeight === undefined
      ? told
      : column([told], { scroll: {}, maxHeight: maxHeight - pad[0] - pad[2] - pinnedHeight });
  return panel({ face: "pane", section: true, label: facts.title, width, maxHeight, pad, body: [scrolled, pinned] });
};

const towerName = (facts: BeforeFacts, id: AspectId, width: number, phone: boolean, press: () => void): UiBox => {
  const { members, chosen, own } = facts;
  const said = (count: number) => (phone ? formatExact(count) : words.aspectStep.members(count));
  const figure = said(members?.(id) ?? 0);
  return kitOf(appLook()).mapLabel.landmark({
    signUrl: courtIcon(aspectMeaning(id), 128),
    mine: own === id && chosen === id ? words.app.you : undefined,
    word: aspectName(id),
    figure: members ? figure : "",
    column: aspects.map((each) => said(members?.(each.id) ?? 0)),
    aspect: id,
    width,
    phone,
    label: aspectName(id),
    press,
    attributes: { "data-aspect-id": String(id), "aria-pressed": String(chosen === id) },
  });
};

const towerNames = (facts: BeforeFacts, { pick }: BeforeDoors, feet: readonly TowerFoot[], phone: boolean): UiBox[] => {
  const names = namesSpread(towersApart(feet) ?? 0, feet.length, phone);
  const { nameUnder } = TOWERS_FRAME[phone ? "phone" : "desktop"];
  return feet.map(({ aspectId, x, y }, index) => ({
    ...towerName(facts, aspectId, names.width, phone, () => pick(aspectId)),
    offset: [names.leftOf(x, index), y + nameUnder] as const,
  }));
};

const beforeBody = (
  facts: BeforeFacts,
  doors: BeforeDoors,
  { feetIn, isChatOpen, goneUnits }: BeforeStand,
  screen: PlaceScreen,
  { middleOfHead, ...room }: PlaceRoom & { middleOfHead: number },
): UiChildren => {
  const { width, phone } = screen;
  const { side } = placeMeasures(phone);
  const paneWidth = paneWidthIn(screen);
  const isShort = phone && room.foot - room.top < SHORT_ROOM;
  const { left, right } = towersSides(screen);
  const titleWidth = phone ? right - left : middleOfHead;
  const head = headOf(facts, goneUnits, { width: titleWidth, phone, isShort });
  const headHeight = sizeWithin(head, titleWidth).height;
  const highestHead = headlineTop(screen);
  const headFoot = highestHead + headHeight;
  const heightOf = (asked: BeforeFacts) => sizeWithin(paneIn(asked, doors, screen, isShort), paneWidth).height;
  const atRest = phone ? heightOf({ ...facts, arePrizesOpen: false }) : 0;
  const paneTop = phone ? headFoot + AIR : room.top + PANE.desktop.above;
  const paneFoot = phone ? room.foot : Math.min(room.foot, launcherChatTop(screen, isChatOpen) - AIR);
  const paneHeight = Math.min(paneFoot - paneTop, heightOf(facts));
  const feet = feetIn({
    head: headFoot + OVER_TOWERS,
    foot:
      (phone ? room.foot - atRest - AIR : room.foot - TOWERS_FRAME.desktop.foot) -
      landmarkHeight(phone) -
      TOWERS_FRAME[towersLayout(screen)].nameUnder,
    left,
    right,
  });
  const coversTowers = phone && facts.arePrizesOpen;
  const aboveTowers = phone && !coversTowers ? Math.min(...feet.map(({ top }) => top)) - headFoot - OVER_TOWERS : 0;
  const headY = highestHead + (Number.isFinite(aboveTowers) ? Math.max(0, aboveTowers / 2) : 0);
  return [
    { ...head, offset: [(width - titleWidth) / 2, headY] },
    ...(coversTowers ? [] : towerNames(facts, doors, feet, phone)),
    {
      ...paneIn(facts, doors, screen, isShort, paneHeight),
      offset: phone
        ? [side, paneFoot - paneHeight]
        : [width - side - paneWidth, paneTop + (paneFoot - paneTop - paneHeight) / 2],
    },
  ];
};

export const beforeScreen = (
  facts: BeforeFacts | null,
  doors: BeforeDoors,
  stand: BeforeStand,
  screen: PlaceScreen,
): UiBox => {
  const { ways, purse, hasLanded } = stand;
  return placeOnBar(
    {
      ways,
      purse,
      body: (room, middleOfHead) => {
        if (!facts) return [inTheMiddle(loadingRows(words.homeStep.loading, "ring"), screen, room)];
        const drawn = beforeBody(facts, doors, stand, screen, { ...room, middleOfHead });
        return hasLanded
          ? [stack(drawn, { width: screen.width, height: screen.height, comesWhole: "before" })]
          : [loadedUnseen(drawn)];
      },
    },
    screen,
  );
};

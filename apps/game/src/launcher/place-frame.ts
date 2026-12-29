import { formatExact, formatPurse, type GloryTier, sharedWords } from "@bibliothecadao/types";

import { PROFILE_PATH } from "@/shell/profile/settings-route";
import { FRAGMENTS_SHELF_PATH } from "@/shell/shop/fragments-route";
import { lordsPurseTextOf, lordsTextOf } from "@/shell/value/ledger";
import type { Painting } from "@/three/constants/paintings";
import type { PlaceScreen } from "@/three/launcher/place";
import { LORDS_PICTURE } from "@/three/constants/kit-pictures";
import type { PriceHolding } from "@/three/ui/parts/price";
import {
  banner,
  button,
  COMPUTER_BAR,
  PHONE_BAR_HEIGHT,
  name,
  panel,
  placeBar,
  type PlaceDoor,
  price,
  shade,
} from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, row, stack, type UiBox, type UiChildren, type UiInsets, type UiMove } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { PLACE_BAR, type PlaceDoorName, words } from "@/ui/design-system/kit/words";

import { windowBanner } from "./windows/small-window";
import { HOME_PATH } from "./places-route";
import type { Purse } from "./use-purse";

export const placeBanner = (
  title: string,
  painting: Painting,
  icon: IconMeaning,
  width: number,
  phone: boolean,
  eyebrow: string = words.footer.realms,
) => banner({ title, ...windowBanner(painting, icon, eyebrow), width, height: phone ? 64 : 80 });

export const insidePanel = (width: number, pad: UiInsets): number =>
  width - sizeWithin(panel({ face: "panel", pad, body: [] }), Infinity).width;

type Open = (path: string) => void;
type BarMiddle = Parameters<typeof placeBar>[0]["middle"];

export interface PlaceDoors {
  doors: Record<PlaceDoorName, PlaceDoor>;
  settings: PlaceDoor;
  about: PlaceDoor;
  inbox: PlaceDoor;
  rank: string | null;
  player: { name: string; portraitUrl: string | null; tier: GloryTier | undefined } | null;
  signIn: (() => void) | null;
  follow: Open;
}

const MEASURES = {
  phone: { side: 8, top: 12, headHeight: 58, foot: 14, leastInSight: 150 },
  desktop: { side: 22, top: 18, headHeight: 76, foot: 20, leastInSight: 0 },
} as const;
export const STACK_GAP = 8;
const BESIDE_GEAR = 4;
const HEAD_GAP = { phone: 6, desktop: 10 } as const;

export const placeMeasures = (phone: boolean) => MEASURES[phone ? "phone" : "desktop"];

export const underHead = (phone: boolean): { side: number; top: number } => {
  const { side, top, headHeight } = placeMeasures(phone);
  return { side, top: top + headHeight + STACK_GAP };
};

const namesOnBar = (phone: boolean) => ({
  before: PLACE_BAR.before,
  after: PLACE_BAR.after[phone ? "phone" : "desktop"],
});

const hasOpenDoor = ({ doors, about }: PlaceDoors, phone: boolean): boolean => {
  const { before, after } = namesOnBar(phone);
  return (!phone && about.isOpen === true) || [...before, ...after].some((name) => doors[name].isOpen);
};

const litLeadsHome = (door: PlaceDoor, chosen: string | null): PlaceDoor =>
  door.href === chosen ? { ...door, href: HOME_PATH, isOpen: true } : door;

export const placeDoorsBar = (
  { doors, follow }: Pick<PlaceDoors, "doors" | "follow">,
  { middle, chosen = null }: { middle: BarMiddle; chosen?: string | null },
  screen: PlaceScreen,
): UiBox => {
  const names = namesOnBar(screen.phone);
  const door = (name: PlaceDoorName) => litLeadsHome(doors[name], chosen);
  return placeBar(
    {
      label: words.app.play,
      middle,
      before: names.before.map(door),
      after: names.after.map(door),
      open: follow,
    },
    screen,
  );
};

const heldFragments = ({ fragments }: Purse, open: Open, phone: boolean): PriceHolding | null =>
  fragments === null
    ? null
    : {
        iconUrl: iconUrl("fragment"),
        value: phone ? formatPurse(String(fragments)) : formatExact(fragments),
        label: sharedWords.fragments.other,
        link: {
          href: FRAGMENTS_SHELF_PATH,
          press: () => open(FRAGMENTS_SHELF_PATH),
        },
      };

const heldLords = ({ lords }: Purse, phone: boolean): PriceHolding | null =>
  lords === null
    ? null
    : {
        iconUrl: LORDS_PICTURE,
        value: phone ? lordsPurseTextOf(lords) : lordsTextOf(lords),
        label: sharedWords.lords,
      };

const purseStrip = (told: readonly (PriceHolding | null | false)[], phone: boolean): UiBox | null => {
  const holdings = told.filter((holding): holding is PriceHolding => Boolean(holding));
  return holdings.length === 0 ? null : price({ holdings, phone });
};

const whoStands = ({ player, signIn, follow }: HeadWays, most: number, phone: boolean, inHall: boolean) => {
  const href = inHall ? HOME_PATH : PROFILE_PATH;
  if (player)
    return name({
      ...player,
      line: words.hall.title,
      plate: { phone, most },
      chosen: inHall,
      href,
      press: () => follow(href),
    });
  return signIn && button(words.app.signIn, signIn, { iconUrl: iconUrl("person"), size: "large" });
};

type HeadWays = Pick<PlaceDoors, "player" | "signIn" | "settings" | "inbox" | "about" | "follow">;

interface PlaceHead {
  ways: HeadWays;
  purse: Purse | null;
  inHall?: boolean;
  isSpending?: boolean;
  under?: UiChildren;
}

export const placeShortcut = (
  door: PlaceDoor,
  follow: Open,
  { width, phone }: Pick<PlaceScreen, "width" | "phone">,
): UiBox => placeBar({ corner: { ...door, press: () => follow(door.href) } }, { width, phone });

const headEnds = (
  { ways, purse, inHall = false, isSpending = false }: PlaceHead,
  { width, phone }: PlaceScreen,
): { player: UiBox; atRight: UiBox } => {
  const { side } = placeMeasures(phone);
  const gap = HEAD_GAP[phone ? "phone" : "desktop"];
  const inside = width - side * 2;
  const isInboxShown = !phone || !isSpending || purse?.fragments == null;
  const held =
    purse && purseStrip([!phone && heldLords(purse, phone), heldFragments(purse, ways.follow, phone)], phone);
  const corner = (door: PlaceDoor) => placeShortcut(door, ways.follow, { width, phone });
  const atRight = row([held, isInboxShown && corner(ways.inbox), corner(ways.settings), !phone && corner(ways.about)], {
    gap: BESIDE_GEAR,
    align: "center",
  });
  const most = inside - sizeWithin(atRight, inside).width - gap;
  return { player: whoStands(ways, most, phone, inHall) ?? row([]), atRight };
};

const middleOfHead = (head: PlaceHead, screen: PlaceScreen): number => {
  const { width, phone } = screen;
  const { player, atRight } = headEnds(head, screen);
  const widest = Math.max(sizeWithin(player, width).width, sizeWithin(atRight, width).width);
  return width - 2 * (placeMeasures(phone).side + widest + HEAD_GAP[phone ? "phone" : "desktop"]);
};

export const placeHead = (head: PlaceHead, screen: PlaceScreen): UiBox => {
  const { width, phone } = screen;
  const { side, top, headHeight } = placeMeasures(phone);
  const inside = width - side * 2;
  const { player, atRight } = headEnds(head, screen);
  const across = row([player, atRight], {
    gap: HEAD_GAP[phone ? "phone" : "desktop"],
    width: inside,
    height: phone ? headHeight : undefined,
    align: phone ? "center" : "start",
    justify: "between",
  });
  return column([across, ...(head.under ?? [])], {
    width: inside,
    gap: STACK_GAP,
    align: "start",
    offset: [side, top],
  });
};

export const placeShade = ({ width, height }: PlaceScreen): UiChildren => {
  const fade = Math.min(180, height / 3);
  return [shade(width, fade, "top", 0.9), { ...shade(width, fade, "foot", 0.9), offset: [0, height - fade] }];
};

export interface PlaceRoom {
  top: number;
  foot: number;
}

export const roomOnBar = ({ height, phone }: Pick<PlaceScreen, "height" | "phone">): PlaceRoom => ({
  top: underHead(phone).top,
  foot: height - placeMeasures(phone).foot - (phone ? PHONE_BAR_HEIGHT : COMPUTER_BAR.height) - STACK_GAP,
});

export const inTheMiddle = (node: UiBox, { width, phone }: PlaceScreen, { top, foot }: PlaceRoom): UiBox => {
  const { side } = placeMeasures(phone);
  return column([node], {
    width,
    height: foot - top,
    offset: [0, top],
    pad: [0, side, 0, side],
    align: "center",
    justify: "center",
  });
};

interface PlaceUnderHead extends Omit<PlaceHead, "under"> {
  ways: PlaceDoors;
  body: (room: PlaceRoom) => UiChildren;
}

interface PlaceOnBar extends Omit<PlaceUnderHead, "body"> {
  body: (room: PlaceRoom, middleOfHead: number) => UiChildren;
  chosen?: string;
  leaveOnGround?: boolean;
}

const emptyGround = ({ width, height, phone }: PlaceScreen, ways: PlaceDoors) =>
  !phone &&
  !ways.doors.chat.isOpen &&
  stack([], {
    width,
    height,
    element: { tag: "div", press: () => ways.follow(HOME_PATH) },
  });

export const placeUnderHead = ({ body, ...head }: PlaceUnderHead, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { top } = underHead(phone);
  return stack(
    [
      ...placeShade(screen),
      emptyGround(screen, head.ways),
      ...body({ top, foot: height - placeMeasures(phone).foot }),
      placeHead(head, screen),
    ],
    {
      width,
      height,
    },
  );
};

const UNSEEN: UiMove = { x: 0, y: 0, scale: 0.001, strength: 0 };

export const loadedUnseen = (body: UiChildren): UiBox => stack(body, { silent: true, view: () => UNSEEN });

const homeOf = (follow: Open): BarMiddle => ({
  word: words.launcherVictory.home,
  href: HOME_PATH,
  press: () => follow(HOME_PATH),
});

export const placeOnBar = (
  { body, chosen, inHall, ways, leaveOnGround, ...rest }: PlaceOnBar,
  screen: PlaceScreen,
): UiBox => {
  const { width, height, phone } = screen;
  const isPlaceLit = !hasOpenDoor(ways, phone);
  const head = { ...rest, ways, inHall: inHall && isPlaceLit };
  const bar = placeDoorsBar(ways, { middle: homeOf(ways.follow), chosen: isPlaceLit ? chosen : null }, screen);
  const room = roomOnBar(screen);
  const givesWayToChat = phone && ways.doors.chat.isOpen;
  return stack(
    [
      ...placeShade(screen),
      leaveOnGround && emptyGround(screen, ways),
      ...(givesWayToChat ? [] : body(room, middleOfHead(head, screen))),
      placeHead(head, screen),
      { ...bar, offset: [(width - sizeWithin(bar, width).width) / 2, room.foot + STACK_GAP] },
    ],
    { width, height },
  );
};

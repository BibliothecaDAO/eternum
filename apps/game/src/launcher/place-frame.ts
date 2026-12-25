import { sharedWords } from "@bibliothecadao/types";

import { WALLET_PATH } from "@/shell/profile/settings-route";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import type { PlaceScreen } from "@/three/launcher/place";
import { orderSign, placePicture } from "@/three/constants/kit-pictures";
import { button, iconButton, name, panel, placeBar, type PlaceDoor, price } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, row, stack, type UiBox, type UiChildren, type UiInsets, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { PLACE_BAR, words } from "@/ui/design-system/kit/words";

import type { Purse } from "./use-purse";

export const EDGE = { phone: 12, desktop: 16 } as const;
const LONG_PLATE = { phone: 268, desktop: 340 } as const;
const HOME_PATH = "/";

interface PlaceFrame {
  title: string;
  purse: Purse | null;
  open: (path: string) => void;
  body: UiNode;
}

export function placeFrame({ title, purse, open, body }: PlaceFrame, screen: PlaceScreen): UiBox {
  const { width, height, phone } = screen;
  const { side, top, headHeight } = placeMeasures(phone);
  const inside = width - side * 2;
  const head = row(
    [
      backPlate(
        {
          title,
          press: () => open(HOME_PATH),
          width: Math.min(inside, LONG_PLATE[phone ? "phone" : "desktop"]),
        },
        phone,
      ),
      !phone && purse && purseLine(purse, open),
    ],
    { width: inside, height: headHeight, offset: [side, top], align: "center", justify: "between" },
  );
  return stack([body, head], { width, height });
}

interface BackPlate {
  title?: string;
  width: number;
  href?: string;
  press: () => void;
}

export const backPlate = ({ title, width, href = HOME_PATH, press }: BackPlate, phone: boolean): UiBox =>
  name({
    name: title ?? words.back,
    spoken: title === undefined ? words.back : `${words.back}, ${title}`,
    arrowUrl: placePicture("back"),
    plate: { width, phone },
    href,
    press,
  });

export const insidePanel = (width: number, pad: UiInsets): number =>
  width - sizeWithin(panel({ face: "panel", pad, body: [] }), Infinity).width;

type Open = (path: string) => void;
type PlayAtTheMiddle = Parameters<typeof placeBar>[0]["play"];

type DoorName = Exclude<(typeof PLACE_BAR.inOrder)[number], "play">;

export interface PlaceDoors {
  doors: Record<DoorName, PlaceDoor>;
  settings: PlaceDoor;
  order: number | null;
  follow: Open;
}

const MEASURES = {
  phone: { side: 8, top: 10, headHeight: 52, plateWidth: 176, foot: 10, leastInSight: 150 },
  desktop: { side: 22, top: 16, headHeight: 64, plateWidth: 250, foot: 18, leastInSight: 0 },
} as const;
const SETTINGS = { width: 130, height: 40, gear: 26 } as const;
export const STACK_GAP = 8;
export const HEAD_GAP = 12;

export const placeMeasures = (phone: boolean) => MEASURES[phone ? "phone" : "desktop"];

export const underHead = (phone: boolean): { side: number; top: number } => {
  const { side, top, headHeight } = placeMeasures(phone);
  return { side, top: top + headHeight + STACK_GAP };
};

export const settingsDoor = ({ settings, follow }: Pick<PlaceDoors, "settings" | "follow">, phone: boolean): UiBox => {
  const { word, iconUrl: gearUrl, href } = settings;
  const press = () => follow(href);
  if (phone) return iconButton(word, gearUrl, press, { withWord: true, href });
  const gear = button(word, press, { href, picture: { url: gearUrl, size: SETTINGS.gear } });
  return { ...gear, width: SETTINGS.width, height: SETTINGS.height };
};

const doorPair = (doors: PlaceDoors["doors"], [first, second]: readonly [DoorName, DoorName]) =>
  [doors[first], doors[second]] as const;

export const placeDoorsBar = (
  { doors, order, follow }: PlaceDoors,
  { play, chosen = null }: { play: PlayAtTheMiddle; chosen?: string | null },
  screen: PlaceScreen,
): UiBox =>
  placeBar(
    {
      label: words.app.play,
      play: play && { ...play, signUrl: order === null ? undefined : orderSign(orderMeaning(order)) },
      before: doorPair(doors, PLACE_BAR.before),
      after: doorPair(doors, PLACE_BAR.after),
      chosen,
      open: follow,
    },
    screen,
  );

export const heldFragments = (
  { fragments }: Purse,
  open: Open,
  overScene: { phone: boolean; narrow?: boolean },
): UiBox | null =>
  fragments === null
    ? null
    : price({
        iconUrl: iconUrl("fragment"),
        value: fragments,
        label: sharedWords.fragments.other,
        overScene,
        opens: { word: words.app.shop, href: FRAGMENTS_PATH, press: () => open(FRAGMENTS_PATH) },
        addIconUrl: iconUrl("plus"),
      });

export const heldLords = ({ lords }: Purse, open: Open, phone: boolean): UiBox | null =>
  lords === null
    ? null
    : price({
        iconUrl: iconUrl("lords"),
        value: lords,
        label: sharedWords.lords,
        overScene: { phone },
        opens: { href: WALLET_PATH, press: () => open(WALLET_PATH) },
      });

export const purseLine = (purse: Purse, open: Open): UiBox =>
  row([heldLords(purse, open, false), heldFragments(purse, open, { phone: false })], { gap: 16, align: "center" });

export interface PlaceRoom {
  top: number;
  foot: number;
}

export interface PlaceRoomOnBar extends PlaceRoom {
  footBehindCrest: number;
}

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

interface PlaceUnderHead {
  title: string;
  ways: PlaceDoors;
  purse: Purse | null;
  back?: () => void;
  body: (room: PlaceRoom) => UiChildren;
}

interface PlaceOnBar extends Omit<PlaceUnderHead, "back" | "body"> {
  body: (room: PlaceRoomOnBar) => UiChildren;
  chosen?: string;
  play: PlayAtTheMiddle;
}

const placeHead = (
  { title, ways, purse, back = () => ways.follow(HOME_PATH) }: Omit<PlaceUnderHead, "body">,
  { width, phone }: PlaceScreen,
): UiBox => {
  const { side, top, headHeight, plateWidth } = placeMeasures(phone);
  const inside = width - side * 2;
  const held = purse && (phone ? heldFragments(purse, ways.follow, { phone }) : purseLine(purse, ways.follow));
  const atRight = row([held, settingsDoor(ways, phone)], { gap: phone ? HEAD_GAP : HEAD_GAP * 2, align: "center" });
  const room = inside - sizeWithin(atRight, inside).width - HEAD_GAP;
  const plate = backPlate({ title, press: back, width: Math.min(plateWidth, room) }, phone);
  return row([plate, atRight], {
    width: inside,
    height: headHeight,
    offset: [side, top],
    align: "center",
    justify: "between",
  });
};

export const placeUnderHead = (place: PlaceUnderHead, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { top, headHeight, foot } = placeMeasures(phone);
  return stack([...place.body({ top: top + headHeight + STACK_GAP, foot: height - foot }), placeHead(place, screen)], {
    width,
    height,
  });
};

export const placeOnBar = (place: PlaceOnBar, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { top, headHeight, foot } = placeMeasures(phone);
  const barOf = (ways: PlaceDoors) => placeDoorsBar(ways, { play: place.play, chosen: place.chosen }, screen);
  const bar = barOf(place.ways);
  const barSize = sizeWithin(bar, width);
  const barTop = height - foot - barSize.height;
  const platesHeight = sizeWithin(barOf({ ...place.ways, order: null }), width).height;
  return stack(
    [
      ...place.body({
        top: top + headHeight + STACK_GAP,
        foot: barTop - STACK_GAP,
        footBehindCrest: height - foot - platesHeight - STACK_GAP,
      }),
      placeHead(place, screen),
      { ...bar, offset: [(width - barSize.width) / 2, barTop] },
    ],
    { width, height },
  );
};

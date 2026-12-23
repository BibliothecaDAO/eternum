import { sharedWords } from "@bibliothecadao/types";

import { WALLET_PATH } from "@/shell/profile/settings-route";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import type { PlaceScreen } from "@/three/launcher/place";
import { orderSign, placePicture } from "@/three/constants/kit-pictures";
import { bigTitle, button, iconButton, name, placeBar, type PlaceDoor, price, shade } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, row, stack, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { PLACE_BAR, words } from "@/ui/design-system/kit/words";

import type { Purse } from "./use-purse";

export const EDGE = { phone: 12, desktop: 16 } as const;
const HEAD_HEIGHT = 44;
const SIDE_SHARE = 0.36;
const HOME_PATH = "/";

interface PlaceFrame {
  title: string;
  purse: Purse | null;
  open: (path: string) => void;
  body: UiNode;
}

export function placeFrame({ title, purse, open, body }: PlaceFrame, screen: PlaceScreen): UiBox {
  const { width, height, phone } = screen;
  const edge = EDGE[phone ? "phone" : "desktop"];
  const inside = width - edge * 2;
  const side = phone ? undefined : inside * SIDE_SHARE;
  const head = row(
    [
      row([button(words.back, () => open(HOME_PATH), { href: HOME_PATH })], { width: side }),
      row([bigTitle(title, { barWidth: width })], {
        grow: 1,
        shrink: true,
        justify: phone ? "start" : "center",
      }),
      row([!phone && purse && purseLine(purse, open)], { width: side, justify: "end" }),
    ],
    { width: inside, height: HEAD_HEIGHT, gap: 10, align: "center" },
  );
  return stack([shade(width, 120, "top", 0.45), body, column([head], { pad: [edge, edge, 0, edge] })], {
    width,
    height,
  });
}

type Open = (path: string) => void;
type PlayAtTheMiddle = Parameters<typeof placeBar>[0]["play"];

type DoorName = Exclude<(typeof PLACE_BAR)[number], "play">;

export interface PlaceDoors {
  doors: Record<DoorName, PlaceDoor>;
  settings: PlaceDoor;
  order: number | null;
  follow: Open;
}

const MEASURES = {
  phone: { side: 8, top: 10, headHeight: 52, plateWidth: 176, foot: 10 },
  desktop: { side: 22, top: 16, headHeight: 64, plateWidth: 250, foot: 18 },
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

const PLAY_AT = PLACE_BAR.indexOf("play");
const isDoor = (name: (typeof PLACE_BAR)[number]): name is DoorName => name !== "play";

export const placeDoorsBar = (
  { doors, order, follow }: PlaceDoors,
  { play, chosen = null }: { play: PlayAtTheMiddle; chosen?: string | null },
  screen: PlaceScreen,
): UiBox =>
  placeBar(
    {
      label: words.app.play,
      play: play && { ...play, signUrl: order === null ? undefined : orderSign(orderMeaning(order)) },
      before: PLACE_BAR.slice(0, PLAY_AT)
        .filter(isDoor)
        .map((name) => doors[name]),
      after: PLACE_BAR.slice(PLAY_AT)
        .filter(isDoor)
        .map((name) => doors[name]),
      chosen,
      open: follow,
    },
    screen,
  );

export const heldFragments = ({ fragments }: Purse, open: Open, phone: boolean): UiBox | null =>
  fragments === null
    ? null
    : price({
        iconUrl: iconUrl("fragment"),
        value: fragments,
        label: sharedWords.fragments.other,
        overScene: { phone },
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
  row([heldLords(purse, open, false), heldFragments(purse, open, false)], { gap: 16, align: "center" });

export interface PlaceRoom {
  top: number;
  foot: number;
}

export const inTheMiddle = (node: UiBox, { width }: PlaceScreen, { top, foot }: PlaceRoom): UiBox =>
  column([node], { width, height: foot - top, offset: [0, top], align: "center", justify: "center" });

interface PlaceUnderHead {
  title: string;
  ways: PlaceDoors;
  purse: Purse | null;
  back?: () => void;
  body: (room: PlaceRoom) => UiChildren;
}

interface PlaceOnBar extends Omit<PlaceUnderHead, "back"> {
  chosen?: string;
  play: PlayAtTheMiddle;
}

const placeHead = (
  { title, ways, purse, back = () => ways.follow(HOME_PATH) }: Omit<PlaceUnderHead, "body">,
  { width, phone }: PlaceScreen,
): UiBox => {
  const { side, top, headHeight, plateWidth } = placeMeasures(phone);
  const inside = width - side * 2;
  const held = purse && (phone ? heldFragments(purse, ways.follow, true) : purseLine(purse, ways.follow));
  const atRight = row([held, settingsDoor(ways, phone)], { gap: phone ? HEAD_GAP : HEAD_GAP * 2, align: "center" });
  const room = inside - sizeWithin(atRight, inside).width - HEAD_GAP;
  const plate = name({
    name: title,
    spoken: `${words.back}, ${title}`,
    arrowUrl: placePicture("back"),
    plate: { width: Math.min(plateWidth, room), phone },
    href: HOME_PATH,
    press: back,
  });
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
  const bar = placeDoorsBar(place.ways, { play: place.play, chosen: place.chosen }, screen);
  const barSize = sizeWithin(bar, width);
  const barTop = height - foot - barSize.height;
  return stack(
    [
      ...place.body({ top: top + headHeight + STACK_GAP, foot: barTop - STACK_GAP }),
      placeHead(place, screen),
      { ...bar, offset: [(width - barSize.width) / 2, barTop] },
    ],
    { width, height },
  );
};

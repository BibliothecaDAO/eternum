import type { PlaceScreen } from "@/three/launcher/place";
import { loadingRows, panel, tabs } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import { column, row, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import {
  inTheMiddle,
  type PlaceDoors,
  placeBanner,
  placeMeasures,
  placeOnBar,
  type PlaceRoom,
  STACK_GAP,
  underHead,
} from "../place-frame";
import type { Purse } from "../use-purse";

const PANE = {
  phone: { width: Infinity, tallest: 440, landInSight: 170 },
  desktop: { width: 440, tallest: 580, landInSight: 0 },
} as const;
const TABS = { height: 36, gap: 8 } as const;
const INSIDE = { side: 18, end: 14, foot: 10 } as const;
const BESIDE_LIST = 12;
const ROW_GAP = 6;

export interface HallFrame {
  purse: Purse | null;
  ways: PlaceDoors;
  hasLanded: boolean;
}

export interface HallPane {
  shown: string;
  title?: string;
  rows: UiChildren;
  foot?: UiNode | null;
}

const lightPane = ({ shown, title, rows, foot }: HallPane, width: number, tallest: number, phone: boolean): UiBox => ({
  ...panel({
    face: "pane",
    key: `pane-${shown}`,
    section: true,
    label: words.hall.title,
    attributes: { role: "region", "data-hall": shown },
    width,
    body: [
      placeBanner(
        title ?? words.hall.title,
        "winter-fortress",
        "person",
        width,
        phone,
        title ? words.hall.title : words.footer.realms,
      ),
      column(rows, { gap: ROW_GAP, pad: [INSIDE.end, INSIDE.side, foot ? 0 : INSIDE.end, INSIDE.side], scroll: {} }),
      foot && row([foot], { pad: [INSIDE.foot, INSIDE.side, INSIDE.end, INSIDE.side], justify: "center" }),
    ],
  }),
  comesWhole: shown,
  maxHeight: tallest,
});

const paneRoom = ({ width: across, phone }: PlaceScreen) => {
  const { side } = placeMeasures(phone);
  const { width, tallest, landInSight } = PANE[phone ? "phone" : "desktop"];
  return { side, width: Math.min(width, across - side * 2), tallest, landInSight };
};

const underTabs = (top: number): number => top + TABS.height + TABS.gap;

export const clearOfHall = (phone: boolean): { side: number; top: number } => {
  const { side, top } = underHead(phone);
  return phone ? { side, top: underTabs(top) } : { side: side + PANE.desktop.width + STACK_GAP, top };
};

export const hallRowsWidth = (screen: PlaceScreen): number => paneRoom(screen).width - INSIDE.side * 2 - BESIDE_LIST;

const onceLanded =
  ({ hasLanded }: HallFrame, body: (room: PlaceRoom) => UiChildren) =>
  (room: PlaceRoom): UiChildren =>
    hasLanded ? body(room) : [];

const hallOnBar = (
  frame: HallFrame & { isGuest?: true },
  body: (room: PlaceRoom) => UiChildren,
  screen: PlaceScreen,
): UiBox =>
  placeOnBar(
    {
      ways: frame.ways,
      inHall: !frame.isGuest,
      leaveOnGround: frame.isGuest,
      purse: frame.purse,
      body: onceLanded(frame, body),
    },
    screen,
  );

const paneStanding = (pane: HallPane, { top, foot }: PlaceRoom, screen: PlaceScreen): UiBox => {
  const { side, width, tallest, landInSight } = paneRoom(screen);
  const standing = lightPane(pane, width, Math.min(tallest, foot - top - landInSight), screen.phone);
  return { ...standing, offset: [side, screen.phone ? foot - heightWithin(standing, width) : top] };
};

export const ownHallPlace = (
  { pane, signs }: { pane: HallPane | null; signs?: (room: PlaceRoom) => UiChildren },
  plates: Parameters<typeof tabs<string>>[0] | null,
  frame: HallFrame,
  screen: PlaceScreen,
): UiBox =>
  hallOnBar(
    frame,
    ({ top, foot }) => {
      const { side, width: across } = paneRoom(screen);
      const under = plates ? { top: underTabs(top), foot } : { top, foot };
      return [
        ...(signs?.(under) ?? []),
        plates &&
          row([tabs({ ...plates, overScene: true })], {
            width: across,
            offset: [side, top],
            element: pane || !plates.chosen ? undefined : { tag: "div", attributes: { "data-hall": plates.chosen } },
          }),
        pane && paneStanding(pane, under, screen),
      ];
    },
    screen,
  );

export const loadingHall = (frame: HallFrame, screen: PlaceScreen): UiBox =>
  hallOnBar(
    frame,
    (room) => [
      inTheMiddle(
        column([loadingRows(words.homeStep.loading, "ring")], {
          element: { tag: "div", attributes: { "data-hall": "loading" } },
        }),
        screen,
        room,
      ),
    ],
    screen,
  );

const guestPlace = (frame: HallFrame, body: (room: PlaceRoom) => UiChildren, screen: PlaceScreen): UiBox =>
  hallOnBar({ ...frame, isGuest: true }, body, screen);

export const guestHallPlace = (pane: HallPane, frame: HallFrame, screen: PlaceScreen): UiBox =>
  guestPlace(frame, (room) => [paneStanding(pane, room, screen)], screen);

export const loadingGuestHall = (frame: HallFrame, screen: PlaceScreen): UiBox =>
  guestPlace(frame, (room) => [inTheMiddle(loadingRows(words.nameWaiting, "ring"), screen, room)], screen);

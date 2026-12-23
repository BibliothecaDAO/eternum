import type { PlaceScreen } from "@/three/launcher/place";
import { loadingRows, panel, tabs } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import { column, row, stack, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import {
  EDGE,
  HEAD_HEIGHT,
  inTheMiddle,
  type PlaceDoors,
  placeFrame,
  placeMeasures,
  placeOnBar,
  type PlaceRoom,
} from "../place-frame";
import { ISLANDS_PATH } from "../places-route";
import type { Purse } from "../use-purse";

const PANEL = {
  phone: { width: Infinity, tallest: 380 },
  desktop: { width: 480, tallest: 560 },
} as const;
const GUEST = { phone: { width: Infinity, edge: 10 }, desktop: { width: 440, edge: 40 } } as const;
const PLATES = { height: 44, gap: 6 } as const;
const INSIDE = { side: 16, end: 14 } as const;
const BESIDE_LIST = 12;
const ROW_GAP = 8;
const FOOT = { height: 48, gap: 10 } as const;

export interface HallFrame {
  purse: Purse | null;
  ways: PlaceDoors;
}

export interface GuestFrame {
  purse: Purse | null;
  open: (path: string) => void;
  back?: () => void;
}

interface HallPanel {
  shown: string;
  rows: UiChildren;
  foot?: UiNode | null;
}

const boltedPanel = (shown: HallPanel, width: number, tallest: number): UiBox => {
  const aroundTheRows = heightWithin(panelWithRowsIn(shown, width, 0), width);
  return panelWithRowsIn(shown, width, tallest - aroundTheRows);
};

const panelWithRowsIn = ({ shown, rows, foot }: HallPanel, width: number, maxHeight: number): UiBox =>
  panel({
    face: "panel",
    section: true,
    label: words.hall.title,
    width,
    pad: [INSIDE.end, INSIDE.side - BESIDE_LIST, INSIDE.end, INSIDE.side],
    gap: FOOT.gap,
    body: [
      column(rows, { gap: ROW_GAP, pad: [0, BESIDE_LIST, 0, 0], scroll: { maxHeight } }),
      foot && row([foot], { height: FOOT.height, pad: [0, BESIDE_LIST, 0, 0], align: "center", justify: "center" }),
    ],
    attributes: { "data-hall": shown },
  });

const hallOnBar = ({ purse, ways }: HallFrame, body: (room: PlaceRoom) => UiChildren, screen: PlaceScreen): UiBox =>
  placeOnBar(
    {
      title: words.hall.title,
      ways,
      purse,
      play: { word: words.app.play, href: ISLANDS_PATH, press: () => ways.follow(ISLANDS_PATH) },
      body,
    },
    screen,
  );

export const ownHallPlace = (
  shown: HallPanel,
  plates: Parameters<typeof tabs<string>>[0] | null,
  frame: HallFrame,
  screen: PlaceScreen,
): UiBox =>
  hallOnBar(
    frame,
    ({ top, foot }) => {
      const { side } = placeMeasures(screen.phone);
      const { width: widest, tallest } = PANEL[screen.phone ? "phone" : "desktop"];
      const width = Math.min(widest, screen.width - side * 2);
      const taken = plates ? PLATES.height + PLATES.gap : 0;
      const height = Math.min(tallest, foot - top - taken);
      return [
        column([plates && tabs(plates), boltedPanel(shown, width, height)], {
          width,
          gap: PLATES.gap,
          offset: [side, screen.phone ? foot - height - taken : top],
        }),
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

const guestPlace = ({ purse, open, back }: GuestFrame, body: UiNode, screen: PlaceScreen): UiBox =>
  placeFrame({ title: words.hall.title, purse, open, back, body }, screen);

export const guestHallPlace = (shown: HallPanel, frame: GuestFrame, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { width: widest, edge } = GUEST[phone ? "phone" : "desktop"];
  const tallest = Math.min(PANEL[phone ? "phone" : "desktop"].tallest, height - 2 * (EDGE.phone + HEAD_HEIGHT));
  const standing = boltedPanel(shown, Math.min(widest, width - edge * 2), tallest);
  const body = stack([standing], {
    width,
    height,
    align: phone ? "end" : "center",
    justify: phone ? "center" : "end",
    pad: [0, edge, phone ? edge : 0, edge],
  });
  return guestPlace(frame, body, screen);
};

export const loadingGuestHall = (frame: GuestFrame, screen: PlaceScreen): UiBox =>
  guestPlace(
    frame,
    inTheMiddle(loadingRows(words.nameWaiting, "ring"), screen, { top: 0, foot: screen.height }),
    screen,
  );

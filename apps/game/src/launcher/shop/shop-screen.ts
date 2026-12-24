import type { UiPageSize } from "@/three/ui/parts/page";
import type { PlaceScreen } from "@/three/launcher/place";
import { button, frame, loadingRows, notice, panel, tabs, TONE, TYPE } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import {
  heldLords,
  inTheMiddle,
  type PlaceDoors,
  placeMeasures,
  placeOnBar,
  type PlaceRoom,
  STACK_GAP,
} from "../place-frame";
import { ISLANDS_PATH } from "../places-route";
import type { Purse } from "../use-purse";
import { heightOfWholeRows } from "../whole-rows";
import { serviceFailure } from "../windows/service-failure";
import { SHELF_GAP, shelfRows, type ShopLinks } from "./shop-shelf";
import type { ShopTab, ShopView } from "./use-shop-view";

const SHELF_WIDTH = 700;
const TALLEST_ON_PHONE = 490;
const BESIDE_SHELF = 12;
const NEXT_ROW_SHOWN = 60;
const RIM_AIR = 3;
const CODE = { phone: { width: 140, lift: 0 }, desktop: { width: 150, lift: 12 } } as const;
const CODE_HEIGHT = 44;
const SHEET_SIDES = 48;
const SHOP_TABS: Record<ShopTab, string> = words.shop.tabs;

export interface ShopFrame {
  purse: Purse | null;
  ways: PlaceDoors;
}

const shopPlace = ({ purse, ways }: ShopFrame, body: (room: PlaceRoom) => UiChildren, screen: PlaceScreen): UiBox =>
  placeOnBar(
    {
      title: words.desktopAppPlace.shop,
      ways,
      purse,
      chosen: ways.doors.shop.href,
      play: { word: words.app.play, href: ISLANDS_PATH, press: () => ways.follow(ISLANDS_PATH) },
      body,
    },
    screen,
  );

const shopTabs = ({ sellsInDollars, tab, chooseTab }: ShopView, phone: boolean): UiBox | false =>
  sellsInDollars &&
  tabs({
    label: words.app.shop,
    face: "under",
    phone,
    chosen: tab,
    choose: chooseTab,
    choices: (Object.keys(SHOP_TABS) as ShopTab[]).map((key) => ({ key, label: SHOP_TABS[key] })),
  });

const newsOf = ({ unread, notice: line }: ShopView): UiBox[] => [
  ...(unread ? [serviceFailure("season", unread.retry)] : []),
  ...(line === null ? [] : [notice({ tint: "muted", line })]),
];

const codeButton = (ask: () => void): UiBox => button(words.sealCode.haveCode, ask);

const underSettings = ({ purse, ways }: ShopFrame, ask: () => void, { width, phone }: PlaceScreen, top: number) => {
  const { side } = placeMeasures(phone);
  const code = CODE[phone ? "phone" : "desktop"];
  return row(
    [
      row([phone && purse && heldLords(purse, ways.follow, true)]),
      { ...codeButton(ask), width: code.width, height: CODE_HEIGHT },
    ],
    { width: width - 2 * side, offset: [side, top - code.lift], align: "center", justify: "between" },
  );
};

const shelfHeightIn = (rows: readonly UiBox[], width: number, room: number): number => {
  const whole = heightOfWholeRows(rows, { width, gap: SHELF_GAP, room });
  const isAllShown = whole === heightOfWholeRows(rows, { width, gap: SHELF_GAP, room: Infinity });
  return isAllShown ? whole : Math.min(room, whole + NEXT_ROW_SHOWN);
};

const shelfPlace = (view: ShopView, links: ShopLinks, { width, phone }: PlaceScreen, room: PlaceRoom): UiBox => {
  const { side } = placeMeasures(phone);
  const across = phone ? width - 2 * side : SHELF_WIDTH;
  const inside = across - BESIDE_SHELF;
  const overShelf = [shopTabs(view, phone), ...newsOf(view)].filter((node): node is UiBox => node !== false);
  const taken = overShelf.reduce((sum, node) => sum + sizeWithin(node, across).height + SHELF_GAP, 0);
  const highest = phone ? room.top + CODE_HEIGHT + STACK_GAP : room.top;
  const top = phone ? Math.max(highest, room.foot - TALLEST_ON_PHONE - taken) : highest;
  const rows = view.state === "ready" ? shelfRows(view, links, { width: inside, phone }) : [];
  return column(
    [
      ...overShelf,
      column(rows, {
        gap: SHELF_GAP,
        pad: [RIM_AIR, BESIDE_SHELF, 0, 0],
        scroll: { maxHeight: RIM_AIR + shelfHeightIn(rows, inside, room.foot - top - taken - RIM_AIR) },
      }),
    ],
    {
      width: across,
      gap: SHELF_GAP,
      offset: [side, top],
      element: { tag: "section", label: words.app.shop, attributes: { "data-shop-page": "" } },
    },
  );
};

export const shopScreen = (view: ShopView, links: ShopLinks, facts: ShopFrame, screen: PlaceScreen): UiBox => {
  if (view.closedLine !== null) return shopSaying(closedShop(view.closedLine, links.askCode), facts, screen);
  if (view.state === "loading") return loadingShop(facts, screen);
  return shopPlace(
    facts,
    (room) => [shelfPlace(view, links, screen, room), underSettings(facts, links.askCode, screen, room.top)],
    screen,
  );
};

export const loadingShop = (facts: ShopFrame, screen: PlaceScreen): UiBox =>
  shopPlace(facts, (room) => [inTheMiddle(loadingRows(words.homeStep.loading, "ring"), screen, room)], screen);

const shopSaying = (body: UiChildren, facts: ShopFrame, screen: PlaceScreen): UiBox =>
  shopPlace(
    facts,
    (room) => [
      inTheMiddle(
        panel({
          face: "panel",
          section: true,
          label: words.app.shop,
          gap: STACK_GAP,
          align: "center",
          pad: [16, 20, 16, 20],
          attributes: { "data-shop-page": "" },
          body,
        }),
        screen,
        room,
      ),
    ],
    screen,
  );

const closedShop = (line: string, askCode: () => void): UiChildren => [
  text(line, TYPE.heading, TONE.gold, { element: { tag: "h2" }, align: "center" }),
  button(words.sealCode.haveCode, askCode),
];

interface StrangerFacts {
  line: string | null;
  verb: string;
  signIn: () => void;
}

export const strangerShop = ({ line, verb, signIn }: StrangerFacts, facts: ShopFrame, screen: PlaceScreen): UiBox =>
  shopSaying(
    [
      text(words.signIn.enterHeading, TYPE.heading, TONE.gold, { element: { tag: "h2" }, align: "center" }),
      line !== null && text(line, TYPE.strong, TONE.ink, { align: "center" }),
      button(verb, signIn, { kind: "primary", size: "large", iconUrl: iconUrl("person") }),
    ],
    facts,
    screen,
  );

export const shopSheet = (view: ShopView, links: ShopLinks, close: () => void, size: UiPageSize): UiBox =>
  frame({
    title: words.shop.title,
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width: size.width,
    maxHeight: size.height,
    attributes: { "data-shop-page": "" },
    over: view.closedLine === null && view.state !== "loading" ? [shopTabs(view, size.phone)] : [],
    body: [
      column(
        view.closedLine === null
          ? sheetShelf(view, links, { width: size.width - SHEET_SIDES, phone: size.phone })
          : closedShop(view.closedLine, links.askCode),
        { gap: SHELF_GAP },
      ),
    ],
  });

const sheetShelf = (view: ShopView, links: ShopLinks, room: { width: number; phone: boolean }): UiChildren =>
  view.state === "loading"
    ? [loadingRows(words.homeStep.loading, "ring")]
    : [
        ...newsOf(view),
        ...(view.state === "ready" ? shelfRows(view, links, room) : []),
        row([codeButton(links.askCode)], { justify: "center" }),
      ];

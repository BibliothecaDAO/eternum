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
  type PlaceRoomOnBar,
  STACK_GAP,
} from "../place-frame";
import { PLACE_TITLES } from "../place-titles";
import { ISLANDS_PATH } from "../places-route";
import type { Purse } from "../use-purse";
import { serviceFailure } from "../windows/service-failure";
import { heightToFirstPrices, SHELF_GAP, shelfRows, type ShopLinks } from "./shop-shelf";
import type { ShopTab, ShopView } from "./use-shop-view";

const SHELF_WIDTH = 700;
const TALLEST_ON_PHONE = 490;
const BESIDE_SHELF = 12;
const RIM_AIR = 3;
const CODE = { phone: { width: 140, lift: 0 }, desktop: { width: 150, lift: 12 } } as const;
const CODE_HEIGHT = 44;
const SHEET_SIDES = 48;
const SHOP_TABS: Record<ShopTab, string> = words.shop.tabs;

export interface ShopFrame {
  purse: Purse | null;
  ways: PlaceDoors;
}

const shopPlace = (
  { purse, ways }: ShopFrame,
  body: (room: PlaceRoomOnBar) => UiChildren,
  screen: PlaceScreen,
): UiBox =>
  placeOnBar(
    {
      title: PLACE_TITLES.shop,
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

const shelfPlace = (
  view: ShopView,
  links: ShopLinks,
  facts: ShopFrame,
  screen: PlaceScreen,
  room: PlaceRoomOnBar,
): UiChildren => {
  const { width, phone } = screen;
  const { side } = placeMeasures(phone);
  const across = phone ? width - 2 * side : SHELF_WIDTH;
  const inside = across - BESIDE_SHELF;
  const overShelf = [shopTabs(view, phone), ...newsOf(view)].filter((node): node is UiBox => node !== false);
  const taken = overShelf.reduce((sum, node) => sum + sizeWithin(node, across).height + SHELF_GAP, 0);
  const underCode = room.top + CODE_HEIGHT + STACK_GAP;
  const pricesFoot = taken + RIM_AIR + heightToFirstPrices(view, links, { width: inside, phone });
  const codeEndsTheShelf = phone && underCode + pricesFoot > room.foot;
  const highest = phone && !codeEndsTheShelf ? underCode : room.top;
  const top = phone ? Math.max(highest, room.footBehindCrest - TALLEST_ON_PHONE - taken) : highest;
  const wares = view.state === "ready" ? shelfRows(view, links, { width: inside, phone }) : [];
  const rows = codeEndsTheShelf ? [...wares, row([codeButton(links.askCode)], { justify: "center" })] : wares;
  const shelf = column(
    [
      ...overShelf,
      column(rows, {
        gap: SHELF_GAP,
        pad: [RIM_AIR, BESIDE_SHELF, room.footBehindCrest - room.foot, 0],
        scroll: { maxHeight: room.footBehindCrest - top - taken },
      }),
    ],
    {
      width: across,
      gap: SHELF_GAP,
      offset: [side, top],
      element: { tag: "section", label: words.app.shop, attributes: { "data-shop-page": "" } },
    },
  );
  return [shelf, !codeEndsTheShelf && underSettings(facts, links.askCode, screen, room.top)];
};

export const shopScreen = (view: ShopView, links: ShopLinks, facts: ShopFrame, screen: PlaceScreen): UiBox => {
  if (view.closedLine !== null) return shopSaying(closedShop(view.closedLine, links.askCode), facts, screen);
  if (view.state === "loading") return loadingShop(facts, screen);
  return shopPlace(facts, (room) => shelfPlace(view, links, facts, screen, room), screen);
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

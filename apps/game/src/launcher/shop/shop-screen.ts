import type { UiPageSize } from "@/three/ui/parts/page";
import type { PlaceScreen } from "@/three/launcher/place";
import { appLook, banner, button, frame, loadingRows, notice, panel, tabs, TONE, TYPE } from "@/three/ui/ui-kit";
import { SEAL_ART_URL, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, stack, text, type UiBox, type UiChildren, type UiImage } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { HOME_PATH } from "../places-route";
import { inTheMiddle, type PlaceDoors, placeOnBar, type PlaceRoom, STACK_GAP } from "../place-frame";
import type { Purse } from "../use-purse";
import { serviceFailure } from "../windows/service-failure";
import { shopBanner } from "./shop-banner";
import { SHELF_GAP, shelfRows, type ShopLinks } from "./shop-shelf";
import { counterBox } from "./pay-seat";
import { shelfHeight, stallShelf, type StallState } from "./stall-shelf";
import type { ShopTab, ShopView } from "./use-shop-view";

const SHOP_TABS: Record<ShopTab, string> = words.shop.tabs;

export interface ShopFrame {
  purse: Purse | null;
  ways: PlaceDoors;
  hasLanded: boolean;
}

const picturesIn = (nodes: UiChildren): UiImage[] =>
  nodes.flatMap((node) => {
    if (!node) return [];
    if (node.kind === "image") return [node];
    return node.kind === "box" ? picturesIn(node.children) : [];
  });

const loadedOnTheWay = (body: UiChildren): UiBox =>
  stack(picturesIn(body).map((picture) => image(picture.url, picture.width, { opacity: 0 })));

const shopPlace = (
  { purse, ways, hasLanded }: ShopFrame,
  body: (room: PlaceRoom) => UiChildren,
  screen: PlaceScreen,
): UiBox =>
  placeOnBar(
    {
      ways,
      purse,
      isSpending: true,
      chosen: ways.doors.shop.href,
      body: (room) => (hasLanded ? body(room) : [loadedOnTheWay(body(room))]),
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

const waitingPayment = ({ title, line, show }: NonNullable<ShopView["waiting"]>): UiBox =>
  notice({
    tint: "gold",
    title,
    line,
    action: show ? button(words.value.checkAgain, show, { size: "small" }) : undefined,
  });

const newsOf = ({ unread, waiting, notice: line }: ShopView): UiBox[] => [
  ...(waiting ? [waitingPayment(waiting)] : []),
  ...(unread ? [serviceFailure("season", unread.retry)] : []),
  ...(line === null ? [] : [notice({ tint: "muted", line })]),
];

const codeButton = (ask: () => void): UiBox => button(words.sealCode.haveCode, ask);

const COUNTER_PAD = { phone: [10, 14, 14, 14], desktop: [12, 20, 20, 20] } as const;
const SCROLL_ROOM = 12;

const codeLine = (askCode: () => void): UiBox =>
  button(words.sealCode.haveCode, askCode, { kind: "bare", size: "small" });

const counterHead = ({ sellsInDollars, tab, chooseTab }: ShopView, askCode: () => void, phone: boolean): UiBox =>
  row(
    [
      sellsInDollars &&
        row(
          [
            tabs({
              label: words.app.shop,
              phone,
              chosen: tab === "packs" ? "packs" : "fragments",
              choose: chooseTab,
              choices: (["packs", "fragments"] as const).map((key) => ({ key, label: SHOP_TABS[key] })),
            }),
          ],
          { width: phone ? 200 : 260 },
        ),
      codeLine(askCode),
    ],
    { align: "center", justify: sellsInDollars ? "between" : "end" },
  );

const counter = (
  view: ShopView,
  { askCode, stall }: { askCode: () => void; stall: StallState },
  screen: PlaceScreen,
  leave: () => void,
): UiBox => {
  const { phone } = screen;
  const pad = COUNTER_PAD[phone ? "phone" : "desktop"];
  const { left, top, width, height } = counterBox(screen);
  const inside = width - pad[1] - pad[3];
  const firstPack = view.moments[0];
  const artUrl = !view.sellsInDollars
    ? SEAL_ART_URL
    : view.tab !== "packs"
      ? iconUrl("fragment", 256)
      : firstPack
        ? shopPackArt(firstPack)
        : SEAL_ART_URL;
  const title = banner({
    title: words.app.shop,
    eyebrow: view.tab === "packs" && firstPack ? words.shop.packs[firstPack] : words.footer.realms,
    painting: "season-citadel",
    artUrl,
    closing: { label: words.close, close: leave },
    width: inside,
    height: height < 400 ? 60 : phone ? 80 : 108,
  });
  const overShelf = [title, counterHead(view, askCode, phone), ...newsOf(view)];
  const taken = overShelf.reduce((sum, node) => sum + sizeWithin(node, inside).height + SHELF_GAP, 0);
  const shelfTall = height - taken - pad[0] - pad[2];
  const rowsIn = (shelf: number) => (view.state === "ready" ? stallShelf(view, stall, { width: shelf, phone }) : []);
  const whole = shelfHeight(rowsIn(inside), inside);
  const scrolls = whole > shelfTall;
  const rows = scrolls ? rowsIn(inside - SCROLL_ROOM) : rowsIn(inside);
  const drawnTall = phone || scrolls ? height : height - shelfTall + whole;
  return {
    ...panel({
      face: "pane",
      section: true,
      label: words.app.shop,
      width,
      height: drawnTall,
      gap: SHELF_GAP,
      pad,
      attributes: { "data-shop-page": "" },
      body: [
        ...overShelf,
        column(rows, {
          key: view.tab,
          pad: [0, scrolls ? SCROLL_ROOM : 0, 0, 0],
          scroll: { maxHeight: shelfTall, stands: stall.shelfAt(view.tab) },
        }),
      ],
    }),
    offset: [left, top],
  };
};

export const shopScreen = (
  view: ShopView,
  held: { askCode: () => void; stall: StallState; stepsAside: boolean },
  facts: ShopFrame,
  screen: PlaceScreen,
): UiBox => {
  if (view.state === "loading" && view.closedLine === null) return loadingShop(facts, screen);

  const standing = () =>
    view.closedLine === null
      ? counter(view, held, screen, () => facts.ways.follow(HOME_PATH))
      : sayingPanel(closedShop(view.closedLine, held.askCode), screen);
  return shopPlace(facts, () => [!held.stepsAside && standing()], screen);
};

export const loadingShop = (facts: ShopFrame, screen: PlaceScreen): UiBox =>
  shopPlace(facts, (room) => [inTheMiddle(loadingRows(words.homeStep.loading, "ring"), screen, room)], screen);

const sayingPanel = (body: UiChildren, screen: PlaceScreen): UiBox => {
  const { left, top, width } = counterBox(screen);
  return {
    ...panel({
      face: "pane",
      section: true,
      label: words.app.shop,
      width,
      gap: STACK_GAP,
      align: "center",
      pad: [40, 32, 40, 32],
      attributes: { "data-shop-page": "" },
      body,
    }),
    offset: [left, top],
  };
};

const closedShop = (line: string, askCode: () => void): UiChildren => [
  text(line, TYPE.strongLarge, TONE.gold, {
    element: { tag: "h2" },
    align: "center",
  }),
  codeLine(askCode),
];

export const shopSheet = (view: ShopView, links: ShopLinks, close: () => void, size: UiPageSize): UiBox =>
  frame({
    title: words.shop.title,
    banner: shopBanner(),
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width: size.width,
    maxHeight: size.height,
    attributes: { "data-shop-page": "" },
    over: view.closedLine === null && view.state !== "loading" ? [shopTabs(view, size.phone)] : [],
    body: [
      column(
        view.closedLine === null
          ? sheetShelf(view, links, { width: size.width - 2 * appLook().skin.window.inside, phone: size.phone })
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

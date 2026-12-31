import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { PlaceScreen } from "@/three/launcher/place";
import { windowKit } from "@/three/game-ui/window-kit";
import { kitOf, placePicture } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, stack, text, type UiBox, type UiChildren, type UiImage } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { HOME_PATH } from "../places-route";
import { inTheMiddle, type PlaceDoors, placeOnBar, type PlaceRoom } from "../place-frame";
import type { Purse } from "../use-purse";
import { serviceFailure } from "../windows/service-failure";
import { SHELF_GAP, shelfRows, type ShopLinks } from "./shop-shelf";
import { counterBox } from "./pay-seat";
import { shelfHeight, stallShelf, type StallState } from "./stall-shelf";
import type { ShopTab, ShopView } from "./use-shop-view";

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
      leaveOnGround: true,
      body: (room) => (hasLanded ? body(room) : [loadedOnTheWay(body(room))]),
    },
    screen,
  );

const shopTabs = ({ sellsInDollars, tab, chooseTab }: ShopView, { look }: FrameSpace): UiBox | false =>
  sellsInDollars &&
  kitOf(look).tabs({
    label: words.app.shop,
    phone: look.phone,
    chosen: tab,
    choose: chooseTab,
    choices: (Object.keys(words.shop.tabs) as ShopTab[]).map((key) => ({ key, label: words.shop.tabs[key] })),
  });

const waitingPayment = ({ title, line, show }: NonNullable<ShopView["waiting"]>, look = windowKit().look): UiBox =>
  kitOf(look).notice({
    tint: "gold",
    title,
    line,
    action: show ? kitOf(look).button(words.value.checkAgain, show, { size: "small" }) : undefined,
  });

const newsOf = ({ unread, waiting, notice: line }: ShopView, look = windowKit().look): UiBox[] => [
  ...(waiting ? [waitingPayment(waiting, look)] : []),
  ...(unread ? [serviceFailure("season", unread.retry, look)] : []),
  ...(line === null ? [] : [kitOf(look).notice({ tint: "muted", line })]),
];

const COUNTER_PAD = { phone: [10, 14, 14, 14], desktop: [12, 20, 20, 20] } as const;
const SCROLL_ROOM = 12;

const codeLine = (askCode: () => void, look = windowKit().look): UiBox =>
  kitOf(look).button(words.sealCode.haveCode, askCode, { kind: "bare", size: "small" });

const counterHead = ({ sellsInDollars, tab, chooseTab }: ShopView, askCode: () => void, phone: boolean): UiBox =>
  row(
    [
      sellsInDollars &&
        row(
          [
            windowKit().tabs({
              label: words.app.shop,
              phone,
              chosen: tab === "packs" ? "packs" : "fragments",
              choose: chooseTab,
              choices: (["packs", "fragments"] as const).map((key) => ({ key, label: words.shop.tabs[key] })),
            }),
          ],
          { width: phone ? 170 : 260 },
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
  const overShelf =
    view.closedLine === null
      ? [counterHead(view, askCode, phone), ...newsOf(view)]
      : closedShop(view.closedLine, askCode);
  if (phone)
    overShelf[0] = row(
      [
        column([overShelf[0]], { grow: 1 }),
        windowKit().iconButton(words.close, courtIcon("close"), leave, { kind: "close" }),
      ],
      {
        align: "center",
        gap: 4,
      },
    );
  else overShelf.unshift(windowKit().read(words.app.shop, "title"));
  const taken = overShelf.reduce((sum, node) => sum + sizeWithin(node, inside).height + SHELF_GAP, 0);
  const shelfTall = height - taken - pad[0] - pad[2];
  const rowsIn = (shelf: number) =>
    view.closedLine === null && view.state === "ready" ? stallShelf(view, stall, { width: shelf, phone }) : [];
  const whole = shelfHeight(rowsIn(inside), inside);
  const scrolls = whole > shelfTall;
  const rows = scrolls ? rowsIn(inside - SCROLL_ROOM) : rowsIn(inside);
  const drawnTall = (phone && view.closedLine === null) || scrolls ? height : height - shelfTall + whole;
  return {
    ...windowKit().panel({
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

  const leave = () => facts.ways.follow(HOME_PATH);
  return shopPlace(facts, () => [!held.stepsAside && counter(view, held, screen, leave)], screen);
};

export const loadingShop = (facts: ShopFrame, screen: PlaceScreen): UiBox =>
  shopPlace(
    facts,
    (room) => [inTheMiddle(windowKit().loadingRows(words.homeStep.loading, "ring"), screen, room)],
    screen,
  );

const closedShop = (line: string, askCode: () => void, look = windowKit().look): UiBox[] => [
  column([
    text(line, look.type.strongLarge, look.tone.gold, {
      element: { tag: "h2" },
      align: "center",
    }),
  ]),
  codeLine(askCode, look),
];

export const shopSheet = (view: ShopView, links: ShopLinks, close: () => void, size: FrameSpace): UiBox =>
  kitOf(size.look).frame({
    iconUrl: placePicture("shop"),
    fullHeight: true,
    title: words.shop.title,
    closing: { label: words.close, close },
    width: size.width,
    maxHeight: size.height,
    attributes: { "data-shop-page": "" },
    over: view.closedLine === null && view.state !== "loading" ? [shopTabs(view, size)] : [],
    body: [
      column(
        view.closedLine === null
          ? sheetShelf(view, links, size.width - 2 * size.look.skin.window.inside, size.look)
          : closedShop(view.closedLine, links.askCode, size.look),
        { gap: SHELF_GAP },
      ),
    ],
  });

const sheetShelf = (view: ShopView, links: ShopLinks, room: number, look: FrameSpace["look"]): UiChildren =>
  view.state === "loading"
    ? [kitOf(look).loadingRows(words.homeStep.loading, "ring")]
    : [
        ...newsOf(view, look),
        ...(view.state === "ready" ? shelfRows(view, links, room, look) : []),
        row([kitOf(look).button(words.sealCode.haveCode, links.askCode, { inline: true })], { justify: "center" }),
      ];

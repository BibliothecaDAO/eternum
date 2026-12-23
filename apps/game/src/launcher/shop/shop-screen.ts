import { formatExact, GIFT_ARCHER_SKIN, sharedWords, STORE_PRODUCTS } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  packSavingsPercent,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_PRICE,
  type ShopItemKind,
  SHOP_PACKS,
} from "@bibliothecadao/eternum/game-client";

import type { UiPageSize } from "@/three/ui/parts/page";
import {
  badge,
  button,
  card,
  cardGrid,
  dockedPanel,
  frame,
  listRow,
  loadingRows,
  notice,
  tabs,
  TONE,
  TYPE,
} from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiChildren, type UiElement } from "@/three/ui/ui-node";
import {
  fragmentBundleArt,
  SEAL_ART_URL,
  shopItemMeaning,
  shopPackArt,
  troopTypeMeaning,
} from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { purchaseItems } from "@/ui/features/frontier/value/shop-items";

import { serviceFailure } from "../windows/service-failure";
import type { MomentPack } from "@/shell/shop/open-moment-packs";
import type { PackId, ShopTab, ShopView } from "./use-shop-view";

const PANEL_WIDTH = 660;
const GAP = 8;
const ACROSS = 3;
const PICTURE = { phone: 64, desktop: 84 } as const;
const ABOVE_SHELF = 190;
const SHEET_SIDES = 48;
const SHOP_TABS: Record<ShopTab, string> = {
  packs: words.shop.tabs.packs,
  fragments: words.shop.fragmentsHeading,
  items: words.shop.itemsHeading,
};
const PRODUCTS = Object.keys(STORE_PRODUCTS) as (keyof typeof STORE_PRODUCTS)[];

interface ShopLinks {
  askSeal: () => void;
  askItem: (kind: ShopItemKind) => void;
  askCode: () => void;
}

type Layout = keyof typeof PICTURE;
const layoutOf = ({ phone }: UiPageSize): Layout => (phone ? "phone" : "desktop");

export const shopScreen = (view: ShopView, links: ShopLinks, size: UiPageSize): UiBox =>
  view.closedLine === null
    ? shopPanel((inside) => openShop(view, links, inside, layoutOf(size), size.height - ABOVE_SHELF), size)
    : shopPanel(() => closedShop(view.closedLine!, links.askCode), size);

export const shopSheet = (view: ShopView, links: ShopLinks, close: () => void, size: UiPageSize): UiBox =>
  frame({
    title: words.shop.title,
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width: size.width,
    maxHeight: size.height,
    attributes: { "data-shop-page": "" },
    body: [
      column(
        view.closedLine === null
          ? openShop(view, links, size.width - SHEET_SIDES, layoutOf(size))
          : closedShop(view.closedLine, links.askCode),
        { gap: GAP },
      ),
    ],
  });

const openShop = (
  view: ShopView,
  links: ShopLinks,
  inside: number,
  layout: Layout,
  shelfHeight?: number,
): UiChildren => [
  view.sellsInDollars &&
    tabs({
      label: words.app.shop,
      face: "boxed",
      chosen: view.tab,
      choose: view.chooseTab,
      choices: (Object.keys(SHOP_TABS) as ShopTab[]).map((key) => ({ key, label: SHOP_TABS[key] })),
    }),
  view.unread && serviceFailure("season", view.unread.retry),
  view.notice !== null && notice({ tint: "muted", line: view.notice }),
  column([view.gift && giftBanner(view.gift), ...shelfNow(view, links, inside, layout)], {
    gap: GAP,
    scroll: shelfHeight === undefined ? undefined : { maxHeight: shelfHeight },
  }),
];

const shelfNow = (view: ShopView, links: ShopLinks, width: number, layout: Layout): UiChildren => {
  if (view.state === "loading") return [loadingRows(words.homeStep.loading)];
  if (view.state === "unread") return [];
  return view.sellsInDollars ? shelf(view, links, width, layout) : storeShelf(view, links);
};

export const shopPanel = (body: (width: number) => UiChildren, size: UiPageSize): UiBox =>
  dockedPanel(
    { label: words.app.shop, body, width: PANEL_WIDTH, gap: GAP, attributes: { "data-shop-page": "" } },
    size,
  );

const shelf = (view: ShopView, links: ShopLinks, width: number, layout: Layout): UiChildren => {
  const grid = (cards: readonly UiBox[]) => cardGrid(cards, { width, across: ACROSS, gap: GAP });
  switch (view.tab) {
    case "packs":
      return [
        sealRow(view, links.askSeal),
        view.sealFailure !== null && notice({ tint: "bad", line: view.sealFailure, urgent: true }),
        grid((["Welcome", ...view.packs] as const).map((packId) => packCard(view, packId, PICTURE[layout]))),
        view.closedPacks.length > 0 && text(words.shop.milestonePacks, TYPE.strong, TONE.gold),
        grid(view.closedPacks.map((packId) => closedPackCard(packId, PICTURE[layout]))),
        row([codeButton(links.askCode)], { justify: "center" }),
      ];
    case "fragments":
      return [grid(PRODUCTS.map((product) => fragmentsCard(view, product, PICTURE[layout])))];
    case "items":
      return view.items.map((kind) => itemRow(view, kind, links.askItem));
  }
};

const storeShelf = (view: ShopView, links: ShopLinks): UiChildren => [
  sealRow(view, links.askSeal),
  view.sealFailure !== null && notice({ tint: "bad", line: view.sealFailure, urgent: true }),
  ...view.items.map((kind) => itemRow(view, kind, links.askItem)),
  row([codeButton(links.askCode)], { justify: "center" }),
];

const codeButton = (ask: () => void): UiBox => button(words.sealCode.haveCode, ask, { size: "small" });

const PRICE_WIDTH = 92;

interface Offer {
  key: string;
  pictureUrl: string;
  name: string;
  line?: string;
  price: UiBox;
  attributes: UiElement["attributes"];
}

const offerRow = ({ key, pictureUrl, name, line, price, attributes }: Offer): UiBox =>
  listRow({
    key,
    pictureUrl,
    title: name,
    detail: line,
    wraps: true,
    controls: [{ ...price, width: PRICE_WIDTH }],
    attributes,
  });

interface Sale {
  word: string;
  spoken: string;
  buy: (() => void) | null;
  owned?: boolean;
  inFragments?: boolean;
}

const priceButton = ({ word, spoken, buy, owned = false, inFragments = false }: Sale): UiBox => {
  const said = owned ? words.shop.owned : word;
  return button(said, buy, {
    size: "small",
    disabled: buy === null,
    iconUrl: inFragments && !owned ? iconUrl("fragment") : undefined,
    spoken: `${spoken}, ${said}`,
  });
};

const sealRow = ({ owned, sales, canBuyNow, sellsInDollars, questBonusPercent }: ShopView, ask: () => void): UiBox => {
  const sale = sales.me ?? sales.gift;
  const isSold = sale !== null && (canBuyNow || sale.spend !== null);
  const price = sellsInDollars
    ? words.fragmentsPage.price(SEAL_PRICE_CENTS)
    : formatExact(nativeFragmentConstants.SEAL_FRAGMENTS);
  return offerRow({
    key: "seal",
    pictureUrl: SEAL_ART_URL,
    name: words.shop.pass,
    line: owned.seal ? words.shop.giftNote : purchaseItems({ kind: "seal" }, questBonusPercent)[0]?.line,
    price: priceButton({
      word: price,
      spoken: words.shop.pass,
      buy: isSold ? ask : null,
      owned: owned.seal,
      inFragments: !sellsInDollars,
    }),
    attributes: { "data-shop-seal": "", ...(owned.seal && { "data-owned": "" }) },
  });
};

const packLine = ({ owned }: ShopView, packId: PackId): string | undefined => {
  if (packId === "Boon") return words.shop.closesWithBoon;
  if (packId !== "Welcome") return undefined;
  if (owned.welcome) return words.shop.giftNote;
  return owned.seal ? words.shop.bonusHeld(sharedWords.ancientSeal) : undefined;
};

const packCard = (view: ShopView, packId: PackId, pictureSize: number): UiBox => {
  const owned = packId === "Welcome" && view.owned.welcome;
  const percent = packSavingsPercent(packId);
  return card({
    inPanel: true,
    key: packId,
    title: words.shop.packs[packId],
    line: packLine(view, packId),
    pictureUrl: shopPackArt(packId),
    pictureSize,
    corner: percent === null || owned ? undefined : badge({ word: words.shop.saveBadge(percent), tint: "good" }),
    foot: priceButton({
      word: words.fragmentsPage.price(SHOP_PACKS[packId].cents),
      spoken: words.shop.packs[packId],
      buy: view.canBuyNow ? () => view.buy({ kind: "pack", packId, ...(owned && { gift: true as const }) }) : null,
      owned,
    }),
    attributes: { "data-shop-pack": packId, ...(owned && { "data-owned": "" }) },
  });
};

const closedPackCard = (packId: MomentPack, pictureSize: number): UiBox =>
  card({
    inPanel: true,
    state: "locked",
    key: packId,
    title: words.shop.packs[packId],
    line: words.shop.packOpensWhen[packId],
    pictureUrl: shopPackArt(packId),
    pictureSize,
    foot: priceButton({
      word: words.fragmentsPage.price(SHOP_PACKS[packId].cents),
      spoken: words.shop.packs[packId],
      buy: null,
    }),
    attributes: { "data-shop-pack-closed": packId },
  });

const giftBanner = ({ isPaid }: NonNullable<ShopView["gift"]>): UiBox =>
  listRow({
    key: "gift",
    pictureUrl: iconUrl(troopTypeMeaning(GIFT_ARCHER_SKIN.troop)),
    title: words.shop.firstPurchase.title,
    detail: isPaid ? words.shop.firstPurchase.onItsWay : words.shop.firstPurchase.line,
    wraps: true,
    controls: [badge({ word: words.shop.firstPurchase.free, tint: "good" })],
    attributes: { "data-shop-gift": "" },
  });

const fragmentsCard = (view: ShopView, product: keyof typeof STORE_PRODUCTS, pictureSize: number): UiBox => {
  const { fragments, cents } = STORE_PRODUCTS[product];
  return card({
    inPanel: true,
    key: product,
    title: `+${formatExact(fragments)}`,
    pictureUrl: fragmentBundleArt(product),
    pictureSize,
    foot: priceButton({
      word: words.fragmentsPage.price(cents),
      spoken: words.fragmentsPage.pack(fragments),
      buy: view.canBuyNow ? () => view.buy(fragments) : null,
    }),
    attributes: { "data-fragment-bundle": String(fragments) },
  });
};

const heldLine = (held: number | undefined): string | undefined => (held ? words.shop.heldCount(held) : undefined);

const itemRow = (view: ShopView, kind: ShopItemKind, ask: (kind: ShopItemKind) => void): UiBox =>
  offerRow({
    key: kind,
    pictureUrl: iconUrl(shopItemMeaning(kind)),
    name: words.shop.items[kind].name,
    line: heldLine(view.itemsHeld?.[kind]),
    price: priceButton({
      word: formatExact(SHOP_ITEM_PRICE[kind]),
      spoken: words.shop.items[kind].name,
      buy: view.buyItem ? () => ask(kind) : null,
      inFragments: true,
    }),
    attributes: { "data-shop-supply": kind },
  });

const closedShop = (line: string, askCode: () => void): UiChildren => [
  text(line, TYPE.heading, TONE.gold, { element: { tag: "h2" } }),
  button(words.sealCode.haveCode, askCode),
];

export const strangerShop = (line: string | null, verb: string, signIn: () => void, size: UiPageSize): UiBox =>
  shopPanel(
    () => [
      text(words.signIn.enterHeading, TYPE.heading, TONE.gold, { element: { tag: "h2" } }),
      line !== null && text(line, TYPE.strong, TONE.ink),
      button(verb, signIn, { kind: "primary", size: "large", iconUrl: iconUrl("person") }),
    ],
    size,
  );

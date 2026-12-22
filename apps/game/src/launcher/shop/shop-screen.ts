import { formatExact, STORE_PRODUCTS } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  packSavingsPercent,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_PRICE,
  type ShopItemKind,
  SHOP_PACK_PRICE_CENTS,
} from "@bibliothecadao/eternum/game-client";

import type { UiPageSize } from "@/three/ui/parts/page";
import { badge, button, card, cardGrid, loadingRows, notice, plate, tabs, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiChildren, type UiElement } from "@/three/ui/ui-node";
import { fragmentBundleArt, SEAL_ART_URL, shopItemMeaning, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { purchaseItems } from "@/ui/features/frontier/value/shop-items";

import { serviceFailure } from "../windows/service-failure";
import type { PackId, ShopTab, ShopView } from "./use-shop-view";

const PANEL_WIDTH = 660;
const PHONE_EDGE = 8;
const DESKTOP_EDGE = 60;
const PAD = 14;
const GAP = 8;
const ACROSS = 3;
const PICTURE = { phone: 64, desktop: 84 } as const;
const ABOVE_SHELF = 190;
const OFFER_PICTURE = 46;
const OFFER_HEIGHT = 60;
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

export const shopScreen = (view: ShopView, links: ShopLinks, size: UiPageSize): UiBox => {
  const layout = size.phone ? "phone" : "desktop";
  const wide = panelWidth(size);
  const inside = wide - PAD * 2;
  return shopPanel(
    [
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
      column(shelfNow(view, links, inside, layout), {
        gap: GAP,
        scroll: { maxHeight: size.height - ABOVE_SHELF },
      }),
    ],
    size,
  );
};

const shelfNow = (view: ShopView, links: ShopLinks, width: number, layout: keyof typeof PICTURE): UiChildren => {
  if (view.state === "loading") return [loadingRows(words.homeStep.loading)];
  return view.sellsInDollars ? shelf(view, links, width, layout) : storeShelf(view, links);
};

const panelWidth = ({ width, phone }: UiPageSize): number =>
  phone ? width - PHONE_EDGE * 2 : Math.min(PANEL_WIDTH, width - DESKTOP_EDGE * 2);

export const shopPanel = (body: UiChildren, size: UiPageSize): UiBox => {
  const { width, height, phone } = size;
  const edge = phone ? PHONE_EDGE : DESKTOP_EDGE;
  return stack(
    [
      plate(
        column(body, {
          width: panelWidth(size),
          gap: GAP,
          pad: [PAD, PAD, PAD, PAD],
          element: { tag: "section", label: words.app.shop, attributes: { "data-shop-page": "" } },
        }),
      ),
    ],
    {
      width,
      height,
      align: phone ? "end" : "center",
      justify: phone ? "center" : "end",
      pad: [0, edge, phone ? PHONE_EDGE : 0, edge],
    },
  );
};

const shelf = (view: ShopView, links: ShopLinks, width: number, layout: keyof typeof PICTURE): UiChildren => {
  const grid = (cards: readonly UiBox[]) => cardGrid(cards, { width, across: ACROSS, gap: GAP });
  switch (view.tab) {
    case "packs":
      return [
        sealRow(view, links.askSeal),
        view.sealFailure !== null && notice({ tint: "bad", line: view.sealFailure, urgent: true }),
        grid((["Welcome", ...view.packs] as const).map((packId) => packCard(view, packId, PICTURE[layout]))),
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
  plate(
    row(
      [
        image(pictureUrl, OFFER_PICTURE),
        column(
          [
            text(name, TYPE.strong, TONE.ink, { lines: 1 }),
            line !== undefined && text(line, TYPE.label, TONE.muted, { lines: 2 }),
          ],
          { grow: 1, shrink: true },
        ),
        { ...price, width: PRICE_WIDTH },
      ],
      { key, height: OFFER_HEIGHT, gap: 10, pad: [0, 8, 0, 8], align: "center", element: { tag: "div", attributes } },
    ),
    { face: "quiet" },
  );

interface Sale {
  word: string;
  spoken: string;
  buy: (() => void) | null;
  owned?: boolean;
  inFragments?: boolean;
}

const priceButton = ({ word, spoken, buy, owned = false, inFragments = false }: Sale): UiBox => {
  const drawn = button(owned ? words.shop.owned : word, buy ?? (() => {}), {
    size: "small",
    disabled: buy === null,
    iconUrl: inFragments && !owned ? iconUrl("fragment") : undefined,
  });
  return { ...drawn, element: { ...drawn.element!, label: `${spoken}, ${owned ? words.shop.owned : word}` } };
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

const shelfCard = (offer: Parameters<typeof card>[0]): UiBox => plate(card(offer), { face: "quiet" });

const packCard = (view: ShopView, packId: PackId, pictureSize: number): UiBox => {
  const owned = packId === "Welcome" && view.owned.welcome;
  const percent = packSavingsPercent(packId);
  return shelfCard({
    key: packId,
    title: words.shop.packs[packId],
    pictureUrl: shopPackArt(packId),
    pictureSize,
    corner: percent === null || owned ? undefined : badge({ word: words.shop.saveBadge(percent), tint: "good" }),
    foot: priceButton({
      word: words.fragmentsPage.price(SHOP_PACK_PRICE_CENTS[packId]),
      spoken: words.shop.packs[packId],
      buy: view.canBuyNow ? () => view.buy({ kind: "pack", packId, ...(owned && { gift: true as const }) }) : null,
      owned,
    }),
    attributes: { "data-shop-pack": packId, ...(owned && { "data-owned": "" }) },
  });
};

const fragmentsCard = (view: ShopView, product: keyof typeof STORE_PRODUCTS, pictureSize: number): UiBox => {
  const { fragments, cents } = STORE_PRODUCTS[product];
  return shelfCard({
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

const itemRow = (view: ShopView, kind: ShopItemKind, ask: (kind: ShopItemKind) => void): UiBox =>
  offerRow({
    key: kind,
    pictureUrl: iconUrl(shopItemMeaning(kind)),
    name: words.shop.items[kind].name,
    price: priceButton({
      word: formatExact(SHOP_ITEM_PRICE[kind]),
      spoken: words.shop.items[kind].name,
      buy: view.buyItem ? () => ask(kind) : null,
      inFragments: true,
    }),
    attributes: { "data-shop-supply": kind },
  });

export const closedShop = (askCode: () => void, size: UiPageSize): UiBox =>
  shopPanel(
    [
      text(words.fragmentsPage.closedTitle, TYPE.heading, TONE.gold, { element: { tag: "h2" } }),
      notice({ tint: "muted", line: words.fragmentsPage.closedLine }),
      button(words.sealCode.haveCode, askCode),
    ],
    size,
  );

export const strangerShop = (line: string | null, verb: string, signIn: () => void, size: UiPageSize): UiBox =>
  shopPanel(
    [
      text(words.signIn.enterHeading, TYPE.heading, TONE.gold, { element: { tag: "h2" } }),
      line !== null && text(line, TYPE.strong, TONE.ink),
      button(verb, signIn, { kind: "primary", size: "large", iconUrl: iconUrl("person") }),
    ],
    size,
  );

import { formatExact, sharedWords, STORE_PRODUCTS } from "@bibliothecadao/types";
import {
  packSavingsPercent,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_PRICE_CENTS,
} from "@bibliothecadao/eternum/game-client";

import type { UiPageSize } from "@/three/ui/parts/page";
import {
  badge,
  button,
  card,
  cardGrid,
  icon,
  listRow,
  loadingRows,
  notice,
  price,
  tabs,
  TONE,
  TYPE,
} from "@/three/ui/ui-kit";
import { APP_LOOK } from "@/three/ui/ui-look";
import { column, row, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { fragmentBundleArt, SEAL_ART_URL, shopItemMeaning, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { codeEntry } from "../codes/code-entry";
import type { useCodeEntry } from "../codes/use-code-entry";
import { giftRow, type GiftCopying } from "../codes/gift-row";
import { serviceFailure } from "../windows/service-failure";
import type { PackId, ShopTab, ShopView } from "./use-shop-view";

const PANEL_WIDTH = 660;
const PHONE_EDGE = 8;
const DESKTOP_EDGE = 60;
const PAD = 14;
const GAP = 12;
const ACROSS = 3;
const PICTURE = { phone: 76, desktop: 124 } as const;
const SHELF_HEIGHT = { phone: 236, desktop: 440 } as const;
const ROW_ICON = 28;
const SHOP_TABS: Record<ShopTab, string> = {
  packs: words.shop.tabs.packs,
  fragments: words.shop.fragmentsHeading,
  items: words.shop.gameSupplies,
};
const PRODUCTS = Object.keys(STORE_PRODUCTS) as (keyof typeof STORE_PRODUCTS)[];

interface ShopLinks {
  askSeal: () => void;
  code: ReturnType<typeof useCodeEntry>;
  copying: GiftCopying;
}

export const shopScreen = (view: ShopView, links: ShopLinks, size: UiPageSize): UiBox => {
  const layout = size.phone ? "phone" : "desktop";
  const wide = panelWidth(size);
  const inside = wide - PAD * 2;
  return shopPanel(
    [
      tabs({
        label: words.app.shop,
        chosen: view.tab,
        choose: view.chooseTab,
        choices: (Object.keys(SHOP_TABS) as ShopTab[]).map((key) => ({ key, label: SHOP_TABS[key] })),
      }),
      view.unread && serviceFailure("season", view.unread.retry),
      view.notice !== null && notice({ line: view.notice }),
      column(view.state === "loading" ? [loadingRows(words.homeStep.loading)] : shelf(view, links, inside, layout), {
        gap: GAP,
        scroll: { maxHeight: Math.min(SHELF_HEIGHT[layout], size.height / 2) },
      }),
    ],
    size,
  );
};

const panelWidth = ({ width, phone }: UiPageSize): number =>
  phone ? width - PHONE_EDGE * 2 : Math.min(PANEL_WIDTH, width - DESKTOP_EDGE * 2);

export const shopPanel = (body: UiChildren, size: UiPageSize): UiBox => {
  const { width, height, phone } = size;
  const edge = phone ? PHONE_EDGE : DESKTOP_EDGE;
  return stack(
    [
      column(body, {
        width: panelWidth(size),
        gap: GAP,
        pad: [PAD, PAD, PAD, PAD],
        paint: APP_LOOK.surface.card.rest,
        element: { tag: "section", label: words.app.shop, attributes: { "data-shop-page": "" } },
      }),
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
        grid([
          welcomeCard(view, PICTURE[layout]),
          sealCard(view, links.askSeal, PICTURE[layout]),
          ...view.packs.map((packId) => packCard(view, packId, PICTURE[layout])),
        ]),
        view.sealFailure !== null && notice({ tint: "bad", line: view.sealFailure, urgent: true }),
      ];
    case "fragments":
      return [grid(PRODUCTS.map((product) => fragmentsCard(view, product, PICTURE[layout])))];
    case "items":
      return itemsShelf(view, links);
  }
};

const dollars = (cents: number): UiBox =>
  row([text(words.fragmentsPage.price(cents), TYPE.strong, TONE.gold)], { justify: "center" });

const saving = (packId: PackId) => {
  const percent = packSavingsPercent(packId);
  return percent === null ? null : badge({ word: words.shop.saveBadge(percent), tint: "good" });
};

const packCard = (view: ShopView, packId: PackId, pictureSize: number): UiBox =>
  card({
    key: packId,
    title: words.shop.packs[packId],
    pictureUrl: shopPackArt(packId),
    pictureSize,
    foot: dollars(SHOP_PACK_PRICE_CENTS[packId]),
    corner: saving(packId),
    press: view.canBuyNow ? () => view.buy({ kind: "pack", packId }) : undefined,
    attributes: { "data-shop-pack": packId },
  });

const welcomeCard = (view: ShopView, pictureSize: number): UiBox => {
  const { welcome } = view.owned;
  return card({
    key: "Welcome",
    title: words.shop.packs.Welcome,
    line: welcome ? words.shop.giftNote : words.shop.oncePerSeason,
    pictureUrl: shopPackArt("Welcome"),
    pictureSize,
    foot: dollars(SHOP_PACK_PRICE_CENTS.Welcome),
    corner: welcome ? badge({ word: words.shop.owned, tint: "good" }) : saving("Welcome"),
    press: view.canBuyNow
      ? () => view.buy({ kind: "pack", packId: "Welcome", ...(welcome && { gift: true as const }) })
      : undefined,
    attributes: { "data-shop-pack": "Welcome", ...(welcome && { "data-owned": "" }) },
  });
};

const sealCard = (view: ShopView, ask: () => void, pictureSize: number): UiBox => {
  const sale = view.sales.me ?? view.sales.gift;
  const isSold = sale !== null && (view.canBuyNow || sale.spend !== null);
  return card({
    key: "seal",
    title: words.shop.pass,
    line: view.owned.seal ? words.shop.giftNote : words.shop.oncePerSeason,
    pictureUrl: SEAL_ART_URL,
    pictureSize,
    foot: dollars(SEAL_PRICE_CENTS),
    corner: view.owned.seal ? badge({ word: words.shop.owned, tint: "good" }) : null,
    press: isSold ? ask : undefined,
    attributes: { "data-shop-seal": "", ...(view.owned.seal && { "data-owned": "" }) },
  });
};

const fragmentsCard = (view: ShopView, product: keyof typeof STORE_PRODUCTS, pictureSize: number): UiBox => {
  const { fragments, cents } = STORE_PRODUCTS[product];
  return card({
    key: product,
    title: formatExact(fragments),
    pictureUrl: fragmentBundleArt(product),
    pictureSize,
    foot: dollars(cents),
    press: view.canBuyNow ? () => view.buy(fragments) : undefined,
    attributes: { "data-fragment-bundle": String(fragments) },
  });
};

const itemsShelf = ({ items, gifts }: ShopView, { code, copying }: ShopLinks): UiChildren => [
  ...items.map((kind) =>
    listRow({
      key: kind,
      lead: [icon(iconUrl(shopItemMeaning(kind)), ROW_ICON)],
      title: words.shop.items[kind].name,
      end: [
        price({
          amounts: [
            {
              iconUrl: iconUrl("fragment"),
              value: formatExact(SHOP_ITEM_PRICE[kind]),
              label: sharedWords.fragments.other,
            },
          ],
        }),
      ],
      attributes: { "data-shop-supply": kind },
    }),
  ),
  ...codeShelf(code),
  ...gifts.map((gift) => giftRow(gift, copying)),
  copying.failed && notice({ tint: "bad", line: words.invite.copyFailed, urgent: true }),
];

export const codeShelf = ({ unread, heldLine, entry }: ShopLinks["code"]): UiChildren => [
  unread && serviceFailure("season", unread),
  heldLine !== null && notice({ tint: "good", iconUrl: iconUrl("final-seal"), line: heldLine }),
  ...(entry ? codeEntry(words.sealCode.haveCode, entry) : []),
];

export const closedShop = (code: ShopLinks["code"], size: UiPageSize): UiBox =>
  shopPanel(
    [
      text(words.fragmentsPage.closedTitle, TYPE.heading, TONE.gold, { element: { tag: "h2" } }),
      notice({ line: words.fragmentsPage.closedLine }),
      ...codeShelf(code),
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

import { formatExact, GIFT_ARCHER_SKIN, STORE_PRODUCTS } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  packSavingsPercent,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_PRICE,
  type ShopItemKind,
  SHOP_PACKS,
} from "@bibliothecadao/eternum/game-client";

import type { MomentPack } from "@/shell/shop/open-moment-packs";
import { notice, panel, price, TONE, TYPE } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { PLATE_LETTERS } from "@/three/ui/ui-look";
import { column, image, row, text, type UiBox, type UiElement } from "@/three/ui/ui-node";
import {
  fragmentBundleArt,
  SEAL_ART_URL,
  shopItemMeaning,
  shopPackArt,
  troopSkinMeaning,
} from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { purchaseItems } from "@/ui/features/frontier/value/shop-items";

import { shelfHead } from "../shelf-head";
import { isSealSold, type PackId, packOrder, type ShopView } from "./use-shop-view";

export interface ShopLinks {
  askSeal: () => void;
  askItem: (kind: ShopItemKind) => void;
  askCode: () => void;
}

interface ShelfRoom {
  width: number;
  phone: boolean;
}

interface Ware {
  key: string;
  pictureUrl: string;
  name: string;
  spoken?: string;
  saving?: string;
  line?: string;
  price: string;
  inFragments?: boolean;
  owned?: boolean;
  buy: (() => void) | null;
  attributes: UiElement["attributes"];
}

export const SHELF_GAP = 6;
const ACROSS = 3;
const CARD = {
  phone: {
    height: 186,
    picture: 74,
    ownedPicture: 48,
    name: PLATE_LETTERS.phone.state,
    under: PLATE_LETTERS.phone.line,
    tagHeight: 34,
  },
  desktop: { height: 286, picture: 164, ownedPicture: 164, name: TYPE.strong, under: TYPE.label, tagHeight: 46 },
} as const;
const CARD_PAD = [12, 10, 12, 10] as const;
const ROW = {
  phone: {
    height: 68,
    sealHeight: 88,
    picture: 48,
    name: PLATE_LETTERS.phone.name,
    line: PLATE_LETTERS.phone.line,
    tag: 84,
  },
  desktop: { height: 84, sealHeight: 84, picture: 62, name: TYPE.strongLarge, line: TYPE.label, tag: 104 },
} as const;
const POINTED_ROW_PAD = [6, 24, 6, 24] as const;
const SNUG_ROW_PAD = [10, 10, 10, 10] as const;
const TAG_WIDTH = 150;
const TAG_SIDES = 20;
const NOT_FOR_SALE = 0.6;
const PRODUCTS = Object.keys(STORE_PRODUCTS) as (keyof typeof STORE_PRODUCTS)[];

const layoutOf = ({ phone }: ShelfRoom) => (phone ? "phone" : "desktop");
const tagState = ({ buy, owned = false }: Ware): "owned" | "off" | undefined => {
  if (buy === null) return "off";
  return owned ? "owned" : undefined;
};

const tagOf = (ware: Ware, tag: { width: number; height: 46 | 38 | 34 }): UiBox =>
  price({
    value: ware.owned ? words.shop.owned : ware.price,
    iconUrl: ware.inFragments && !ware.owned ? iconUrl("fragment") : undefined,
    state: tagState(ware),
    tag,
  });

const pressOf = ({ spoken, name, price, owned, buy, attributes }: Ware) => ({
  label: `${spoken ?? name}, ${owned ? words.shop.owned : price}`,
  press: buy ?? undefined,
  disabled: buy === null,
  attributes: { ...attributes, ...(owned && { "data-owned": "" }) },
});

const wareCard = (ware: Ware, room: ShelfRoom, width: number, height?: number): UiBox => {
  const { picture, ownedPicture, name, under, tagHeight } = CARD[layoutOf(room)];
  return panel({
    ...pressOf(ware),
    key: ware.key,
    face: "block",
    width,
    height,
    gap: SHELF_GAP,
    align: "center",
    justify: "between",
    pad: CARD_PAD,
    body: [
      column(
        [
          image(ware.pictureUrl, ware.owned ? ownedPicture : picture, { opacity: ware.buy ? 1 : NOT_FOR_SALE }),
          text(ware.name, name, TONE.ink, { align: "center" }),
          ware.saving !== undefined && text(ware.saving, under, TONE.gold, { align: "center" }),
          ware.line !== undefined && text(ware.line, under, TONE.muted, { align: "center" }),
        ],
        { gap: 2, align: "center" },
      ),
      tagOf(ware, { width: Math.min(TAG_WIDTH, width - TAG_SIDES), height: tagHeight }),
    ],
  });
};

const cardLine = (wares: readonly Ware[], room: ShelfRoom): UiBox => {
  const width = (room.width - SHELF_GAP * (ACROSS - 1)) / ACROSS;
  const height = Math.max(
    CARD[layoutOf(room)].height,
    ...wares.map((ware) => sizeWithin(wareCard(ware, room, width), width).height),
  );
  return row(
    wares.map((ware) => wareCard(ware, room, width, height)),
    { gap: SHELF_GAP },
  );
};

const cards = (wares: readonly Ware[], room: ShelfRoom): UiBox[] =>
  Array.from({ length: Math.ceil(wares.length / ACROSS) }, (_, line) =>
    cardLine(wares.slice(line * ACROSS, (line + 1) * ACROSS), room),
  );

const wareRow = (ware: Ware, room: ShelfRoom, least: number, pointed = false): UiBox => {
  const { picture, name, line, tag } = ROW[layoutOf(room)];
  const rowOf = (height?: number, isPointed = false) =>
    panel({
      ...pressOf(ware),
      key: ware.key,
      face: "button",
      pointed: isPointed,
      width: room.width,
      height,
      justify: "center",
      pad: isPointed ? POINTED_ROW_PAD : SNUG_ROW_PAD,
      body: [
        row(
          [
            image(ware.pictureUrl, picture, { opacity: ware.buy ? 1 : NOT_FOR_SALE }),
            column(
              [
                text(ware.name, name, TONE.ink, { lines: 2 }),
                ware.line !== undefined && text(ware.line, line, TONE.muted),
              ],
              { grow: 1 },
            ),
            tagOf(ware, { width: tag, height: 38 }),
          ],
          { gap: 10, align: "center" },
        ),
      ],
    });
  const heightOf = (isPointed: boolean) => Math.max(least, sizeWithin(rowOf(undefined, isPointed), room.width).height);
  const fitsPointed = pointed && heightOf(true) === least;
  return rowOf(heightOf(fitsPointed), fitsPointed);
};

const sealRow = (view: ShopView, ask: () => void, room: ShelfRoom): UiBox => {
  const { owned, sellsInDollars, questBonusPercent } = view;
  const seal: Ware = {
    key: "seal",
    pictureUrl: SEAL_ART_URL,
    name: words.shop.pass,
    line: owned.seal ? words.shop.giftNote : purchaseItems({ kind: "seal" }, questBonusPercent)[0]?.line,
    price: sellsInDollars
      ? words.fragmentsPage.price(SEAL_PRICE_CENTS)
      : formatExact(nativeFragmentConstants.SEAL_FRAGMENTS),
    inFragments: !sellsInDollars,
    owned: owned.seal,
    buy: isSealSold(view) ? ask : null,
    attributes: { "data-shop-seal": "" },
  };
  return wareRow(seal, room, ROW[layoutOf(room)].sealHeight, true);
};

const packLine = ({ owned }: ShopView, packId: PackId): string | undefined => {
  if (packId === "Boon") return words.shop.closesWithBoon;
  if (packId !== "Welcome") return undefined;
  if (owned.welcome) return words.shop.giftNote;
  return owned.seal ? words.shop.bonusHeld : undefined;
};

const packWare = (view: ShopView, packId: PackId): Ware => {
  const owned = packId === "Welcome" && view.owned.welcome;
  const percent = packSavingsPercent(packId);
  return {
    key: packId,
    pictureUrl: shopPackArt(packId),
    name: words.shop.packs[packId],
    saving: percent === null || owned ? undefined : words.shop.saveBadge(percent),
    line: packLine(view, packId),
    price: words.fragmentsPage.price(SHOP_PACKS[packId].cents),
    owned,
    buy: view.canBuyNow ? () => view.buy(packOrder(view, packId)) : null,
    attributes: { "data-shop-pack": packId },
  };
};

const laterPackWare = (packId: MomentPack): Ware => ({
  key: packId,
  pictureUrl: shopPackArt(packId),
  name: words.shop.packs[packId],
  line: words.shop.packOpensWhen[packId],
  price: words.fragmentsPage.price(SHOP_PACKS[packId].cents),
  buy: null,
  attributes: { "data-shop-pack-closed": packId },
});

const bundleWare = (view: ShopView, product: keyof typeof STORE_PRODUCTS): Ware => {
  const { fragments, cents } = STORE_PRODUCTS[product];
  return {
    key: product,
    pictureUrl: fragmentBundleArt(product),
    name: `+${formatExact(fragments)}`,
    spoken: words.fragmentsPage.pack(fragments),
    price: words.fragmentsPage.price(cents),
    buy: view.canBuyNow ? () => view.buy(fragments) : null,
    attributes: { "data-fragment-bundle": String(fragments) },
  };
};

const itemRow = (view: ShopView, kind: ShopItemKind, ask: ShopLinks["askItem"], room: ShelfRoom): UiBox => {
  const held = view.itemsHeld?.[kind];
  const item: Ware = {
    key: kind,
    pictureUrl: iconUrl(shopItemMeaning(kind), 128),
    name: words.shop.items[kind].name,
    line: held ? words.shop.heldCount(held) : undefined,
    price: formatExact(SHOP_ITEM_PRICE[kind]),
    inFragments: true,
    buy: view.buyItem ? () => ask(kind) : null,
    attributes: { "data-shop-supply": kind },
  };
  return wareRow(item, room, ROW[layoutOf(room)].height);
};

const giftLine = ({ isPaid }: NonNullable<ShopView["gift"]>, room: ShelfRoom): UiBox => {
  const { title, onItsWay, line } = words.shop.firstPurchase;
  const told = notice({
    stands: true,
    tint: "muted",
    iconUrl: iconUrl(troopSkinMeaning(GIFT_ARCHER_SKIN), 128),
    title,
    line: text(isPaid ? onItsWay : line, ROW[layoutOf(room)].line, TONE.ink),
  });
  return { ...told, key: "gift", element: { tag: "div", attributes: { "data-shop-gift": "" } } };
};

const packsShelf = (view: ShopView, room: ShelfRoom): UiBox[] => [
  ...cards(
    (["Welcome", ...view.packs] as const).map((packId) => packWare(view, packId)),
    room,
  ),
  ...(view.closedPacks.length === 0
    ? []
    : [
        shelfHead({ key: "later", title: words.shop.milestonePacks }, room.width, room),
        ...cards(view.closedPacks.map(laterPackWare), room),
      ]),
];

export const heightToFirstPrices = (view: ShopView, links: ShopLinks, room: ShelfRoom): number => {
  if (!view.sellsInDollars) return 0;
  const rows = shelfRows({ ...view, tab: "packs" }, links, room);
  const firstPacks = rows.length - packsShelf(view, room).length;
  return rows
    .slice(0, firstPacks + 1)
    .reduce((sum, each, index) => sum + (index > 0 ? SHELF_GAP : 0) + sizeWithin(each, room.width).height, 0);
};

export const shelfRows = (view: ShopView, links: ShopLinks, room: ShelfRoom): UiBox[] => {
  const items = () => view.items.map((kind) => itemRow(view, kind, links.askItem, room));
  const seal = () => [
    sealRow(view, links.askSeal, room),
    ...(view.sealFailure === null ? [] : [notice({ tint: "bad", line: view.sealFailure, urgent: true })]),
  ];
  const gift = view.gift ? [giftLine(view.gift, room)] : [];
  if (!view.sellsInDollars) return [...seal(), ...items()];
  switch (view.tab) {
    case "packs":
      return [...gift, ...seal(), ...packsShelf(view, room)];
    case "fragments":
      return [
        ...gift,
        ...cards(
          PRODUCTS.map((product) => bundleWare(view, product)),
          room,
        ),
      ];
    case "items":
      return [...gift, ...items()];
  }
};

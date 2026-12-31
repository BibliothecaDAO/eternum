import { formatExact } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_PRICE,
  type ShopItemKind,
  SHOP_PACKS,
} from "@bibliothecadao/eternum/game-client";

import type { MomentPack } from "@/shell/shop/open-moment-packs";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";

import { column, image, row, text, type UiBox, type UiElement } from "@/three/ui/ui-node";
import { SEAL_ART_URL, shopItemMeaning, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";
import { bundleOffers, giftLine, packOffer, passBenefit, spokenPrice } from "./offers";

import { isSealSold, type PackId, type ShopView } from "./use-shop-view";

export interface ShopLinks {
  askSeal: () => void;
  askItem: (kind: ShopItemKind) => void;
  askCode: () => void;
}

interface Ware {
  key: string;
  pictureUrl: string;
  name: string;
  spoken?: string;
  saving?: string;
  holds?: string;
  note?: string;
  price: string;
  inFragments?: boolean;
  owned?: boolean;
  buy: (() => void) | null;
  attributes: UiElement["attributes"];
}

export const SHELF_GAP = 6;
const ACROSS = 3;
export const shelfRows = (view: ShopView, links: ShopLinks, shelfWidth: number, look: HudLook): UiBox[] => {
  const { notice, panel, price, paneGroup } = kitOf(look);
  const { tone: TONE, type: TYPE } = look;
  const CARD = {
    height: 186,
    picture: 74,
    name: TYPE.labelStrong,
    under: TYPE.tile,
    tagHeight: 34,
  } as const;
  const CARD_PAD = [12, 4, 12, 4] as const;
  const ROW = {
    height: 68,
    sealHeight: 88,
    picture: 58,
    name: TYPE.strong,
    line: TYPE.tile,
    tag: 84,
  } as const;
  const WIDE_ROW_PAD = [6, 24, 6, 24] as const;
  const SNUG_ROW_PAD = [10, 10, 10, 10] as const;
  const TAG_WIDTH = 150;
  const TAG_SIDES = 20;
  const NOT_FOR_SALE = 0.6;

  const tagState = ({ buy, owned = false }: Ware): "owned" | "off" | undefined => {
    if (buy === null) return "off";
    return owned ? "owned" : undefined;
  };

  const tagOf = (ware: Ware, tag: { width: number; height: 38 | 34 }): UiBox =>
    price({
      value: ware.price,
      iconUrl: ware.inFragments ? courtIcon("fragment") : undefined,
      state: tagState(ware),
      tag,
    });

  const pressOf = ({ spoken, name, price, inFragments, owned, buy, attributes }: Ware) => ({
    label: words.shop.listed([
      spokenPrice(spoken ?? name, price, inFragments),
      ...(owned ? [words.shop.owned, words.shop.giftNote] : []),
    ]),
    press: buy ?? undefined,
    disabled: buy === null,
    attributes: { ...attributes, ...(owned && { "data-owned": "" }) },
  });

  const wareCard = (ware: Ware, width: number, height?: number): UiBox => {
    const { picture, name, under, tagHeight } = CARD;
    return panel({
      ...pressOf(ware),
      key: ware.key,
      face: "bare",
      width,
      height,
      gap: SHELF_GAP,
      align: "center",
      justify: "between",
      pad: CARD_PAD,
      body: [
        column(
          [
            image(ware.pictureUrl, picture, { opacity: ware.buy ? 1 : NOT_FOR_SALE }),
            text(ware.name, name, TONE.ink, { align: "center", lines: 2, leastSize: 10 }),
            ware.holds !== undefined && text(ware.holds, under, TONE.muted, { align: "center", leastSize: 10 }),
          ],
          { gap: 2, align: "center" },
        ),
        tagOf(ware, { width: Math.min(TAG_WIDTH, width - TAG_SIDES), height: tagHeight }),
      ],
    });
  };

  const cardLine = (wares: readonly Ware[]): UiBox => {
    const width = (shelfWidth - SHELF_GAP * (ACROSS - 1)) / ACROSS;
    const height = Math.max(CARD.height, ...wares.map((ware) => sizeWithin(wareCard(ware, width), width).height));
    return row(
      wares.map((ware) => wareCard(ware, width, height)),
      { gap: SHELF_GAP },
    );
  };

  const cards = (wares: readonly Ware[]): UiBox[] =>
    Array.from({ length: Math.ceil(wares.length / ACROSS) }, (_, line) =>
      cardLine(wares.slice(line * ACROSS, (line + 1) * ACROSS)),
    );

  const wareRow = (ware: Ware, least: number, allowWidePad = false): UiBox => {
    const { picture, name, line, tag } = ROW;
    const caption = ware.owned ? words.shop.owned : ware.saving;
    const rowOf = (height?: number, widePad = false) =>
      panel({
        ...pressOf(ware),
        key: ware.key,
        face: "bare",
        width: shelfWidth,
        height,
        justify: "center",
        pad: widePad ? WIDE_ROW_PAD : SNUG_ROW_PAD,
        body: [
          row(
            [
              image(ware.pictureUrl, picture, { opacity: ware.buy ? 1 : NOT_FOR_SALE }),
              column(
                [
                  text(ware.name, name, TONE.ink, { lines: 2, leastSize: 10 }),
                  ware.holds !== undefined && text(ware.holds, line, TONE.muted),
                  ware.note && text(ware.note, line, TONE.gold),
                ],
                { grow: 1 },
              ),
              column([tagOf(ware, { width: tag, height: 38 }), caption && text(caption, TYPE.labelStrong, TONE.gold)], {
                gap: 4,
                align: "center",
              }),
            ],
            { gap: 10, align: "center" },
          ),
        ],
      });
    const heightOf = (widePad: boolean) => Math.max(least, sizeWithin(rowOf(undefined, widePad), shelfWidth).height);
    const fitsWidePad = allowWidePad && heightOf(true) === least;
    return rowOf(heightOf(fitsWidePad), fitsWidePad);
  };

  const sealRow = (view: ShopView, ask: () => void): UiBox => {
    const { owned, sellsInDollars } = view;
    const seal: Ware = {
      key: "seal",
      pictureUrl: SEAL_ART_URL,
      name: words.shop.pass,
      holds: passBenefit(view),
      price: sellsInDollars
        ? words.fragmentsPage.price(SEAL_PRICE_CENTS)
        : formatExact(nativeFragmentConstants.SEAL_FRAGMENTS),
      inFragments: !sellsInDollars,
      owned: owned.seal,
      buy: isSealSold(view) ? ask : null,
      attributes: { "data-shop-seal": "" },
    };
    return wareRow(seal, ROW.sealHeight, true);
  };

  const packWare = (view: ShopView, packId: PackId): Ware => {
    return { ...packOffer(view, packId), attributes: { "data-shop-pack": packId } };
  };

  const laterPackWare = (packId: MomentPack): Ware => ({
    key: packId,
    pictureUrl: shopPackArt(packId),
    name: words.shop.packs[packId],
    holds: words.shop.packOpensWhen[packId],
    price: words.fragmentsPage.price(SHOP_PACKS[packId].cents),
    buy: null,
    attributes: { "data-shop-pack-closed": packId },
  });

  const itemRow = (view: ShopView, kind: ShopItemKind, ask: ShopLinks["askItem"]): UiBox => {
    const held = view.itemsHeld?.[kind];
    const item: Ware = {
      key: kind,
      pictureUrl: courtIcon(shopItemMeaning(kind), 128),
      name: words.shop.items[kind].name,
      holds: words.shop.itemDoes[kind],
      note: held ? words.shop.heldCount(held) : undefined,
      price: formatExact(SHOP_ITEM_PRICE[kind]),
      inFragments: true,
      buy: view.buyItem ? () => ask(kind) : null,
      attributes: { "data-shop-supply": kind },
    };
    return wareRow(item, ROW.height);
  };

  const packsShelf = (view: ShopView): UiBox[] => [
    ...(["Welcome", ...view.packs] as const).map((packId) => wareRow(packWare(view, packId), ROW.height)),
    ...(view.closedPacks.length === 0
      ? []
      : [paneGroup(words.shop.milestonePacks, cards(view.closedPacks.map(laterPackWare)))!]),
  ];

  const items = () => view.items.map((kind) => itemRow(view, kind, links.askItem));
  const seal = () => [
    sealRow(view, links.askSeal),
    ...(view.sealFailure === null ? [] : [notice({ tint: "bad", line: view.sealFailure, urgent: true })]),
  ];
  const gift = view.gift ? [giftLine(view.gift, { phone: true }, look)] : [];
  if (!view.sellsInDollars) return [...seal(), ...items()];
  switch (view.tab) {
    case "packs":
      return [...gift, ...seal(), ...packsShelf(view)];
    case "fragments":
      return [...gift, ...cards(bundleOffers(view))];
    case "items":
      return [...gift, ...items()];
  }
};

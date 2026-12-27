import { formatCharge, formatExact, GIFT_ARCHER_SKIN, STORE_PRODUCTS } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  packSavingsPercent,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_PRICE,
  type ShopItemKind,
  SHOP_PACKS,
} from "@bibliothecadao/eternum/game-client";

import type { MomentPack } from "@/shell/shop/open-moment-packs";
import { firstSealFor, type SealFor } from "@/shell/shop/seal-sales";
import { sizeWithin } from "@/three/ui/ui-layout";
import {
  badge,
  button,
  cardGrid,
  notice,
  paneGroup,
  paneLine,
  panel,
  read,
  rule,
  tabs,
  TONE,
  TYPE,
} from "@/three/ui/ui-kit";
import { PLATE_LETTERS } from "@/three/ui/ui-look";
import { column, image, row, text, type UiBox, type UiChildren, type UiStanding } from "@/three/ui/ui-node";
import {
  fragmentBundleArt,
  SEAL_ART_URL,
  shopItemMeaning,
  shopPackArt,
  troopSkinMeaning,
} from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { type OfferItem, purchaseItems } from "@/ui/features/frontier/value/shop-items";

import { isSealSold, type PackId, packOrder, type ShopTab, type ShopView } from "./use-shop-view";
import type { WantedPurchase } from "./wanted-purchase";

export interface StallState {
  open: string | null;
  toggle: (key: string) => void;
  show: (key: string) => void;
  sealFor: SealFor;
  chooseSealFor: (sealFor: SealFor) => void;
  payForItem: (view: ShopView, kind: ShopItemKind) => UiChildren;
  signIn: ((wanted: WantedPurchase) => void) | null;
  shelfAt: (tab: ShopTab) => UiStanding;
}

interface Room {
  width: number;
  phone: boolean;
}

interface Ware {
  key: string;
  pictureUrl: string;
  name: string;
  holds: string;
  saving?: string;
  price: string;
  inFragments?: boolean;
  isNew?: boolean;
  buy: (() => void) | null;
  waits: string | null;
  inside: () => UiChildren;
}

const CARD_GAP = 2;
const BETWEEN_COLUMNS = 28;
const PRICE_WIDTH = { phone: 84, desktop: 92 } as const;
const BUNDLE = {
  phone: { gap: 6, picture: 96, price: 88, letters: TYPE.strongLarge },
  desktop: { gap: 16, picture: 168, price: 110, letters: TYPE.value },
} as const;
const LATER = { phone: { across: 3, picture: 60 }, desktop: { across: 5, picture: 68 } } as const;
const LATER_STRENGTH = 0.75;
const PRODUCTS = Object.keys(STORE_PRODUCTS) as (keyof typeof STORE_PRODUCTS)[];

const layoutOf = ({ phone }: Room) => (phone ? "phone" : "desktop");

const priceButton = (
  { name, price, inFragments, buy, waits }: Pick<Ware, "name" | "price" | "inFragments" | "buy" | "waits">,
  width: number,
): UiBox => ({
  ...button(price, buy, {
    kind: "send",
    size: "price",
    disabled: buy === null,
    busy: waits ?? undefined,
    iconUrl: inFragments ? iconUrl("fragment") : undefined,
    spoken: `${name}, ${price}`,
  }),
  width,
});

const wareLine = (ware: Ware, room: Room, { open, toggle }: StallState): UiBox =>
  paneLine({
    key: ware.key,
    title: ware.name,
    detail: ware.holds,
    pictured: { url: ware.pictureUrl, ...room },
    faint: !ware.buy && !ware.waits,
    mark: ware.isNew ? badge({ word: words.launcherHome.newOffer, isNews: true }) : undefined,
    foot: [
      priceButton(ware, PRICE_WIDTH[layoutOf(room)]),
      ware.saving !== undefined && text(ware.saving, TYPE.labelStrong, TONE.gold, { lines: 1 }),
    ],
    fold: { open: open === ware.key, toggle: () => toggle(ware.key), body: ware.inside },
    attributes: { "data-ware": ware.key },
  });

const ruled = (lines: readonly UiBox[]): UiBox[] =>
  lines.flatMap((line, index) => (index === 0 ? [line] : [rule(), line]));

const wareLines = (wares: readonly Ware[], room: Room, state: StallState): UiBox => {
  if (room.phone) return column(ruled(wares.map((ware) => wareLine(ware, room, state))));
  const half = { ...room, width: (room.width - BETWEEN_COLUMNS) / 2 };
  const side = (odd: number) =>
    column(ruled(wares.filter((_, index) => index % 2 === odd).map((ware) => wareLine(ware, half, state))), {
      width: half.width,
    });
  return row([side(0), side(1)], { gap: BETWEEN_COLUMNS, align: "start" });
};

export const insideLines = (rewards: readonly OfferItem[]): UiBox[] =>
  rewards.map(({ icon, figure, label }) => paneLine({ key: label, lead: iconUrl(icon), title: `${figure} ${label}` }));

const holdsOf = (packId: PackId): string => {
  const { fragments, items, questBoostDays } = SHOP_PACKS[packId];
  const [only, another] = items;
  if (only && !another && fragments === 0 && questBoostDays === 0) return words.shop.itemDoes[only.kind];
  return words.shop.listed([
    ...(fragments > 0 ? [words.fragmentsPage.pack(fragments)] : []),
    ...items.map(({ kind, count }) => words.shop.itemTimes(kind, count)),
    ...(questBoostDays > 0 ? [words.shop.bonusOf(questBoostDays)] : []),
  ]);
};

const packWare = (view: ShopView, packId: PackId): Ware => {
  const isGift = packId === "Welcome" && view.owned.welcome;
  const percent = packSavingsPercent(packId);
  const isMoment = view.moments.includes(packId as MomentPack);
  return {
    key: packId,
    pictureUrl: shopPackArt(packId),
    name: isGift ? words.shop.giftOf(words.shop.packs[packId]) : words.shop.packs[packId],
    holds: isGift ? words.shop.giftNote : holdsOf(packId),
    saving: percent === null ? undefined : words.shop.saveBadge(percent),
    price: words.fragmentsPage.price(SHOP_PACKS[packId].cents),
    isNew: isMoment,
    buy: view.inDollars(packOrder(view, packId)),
    waits: view.waitingFor(`pack-${packId}`),
    inside: () => [
      ...insideLines(purchaseItems({ kind: "pack", packId }, view.questBonusPercent)),
      packId === "Boon" && read(words.shop.closesWithBoon),
      packId === "Welcome" && !isGift && view.owned.seal && read(words.shop.bonusHeld),
    ],
  };
};

const sealSaleOf = ({ sales }: ShopView, { sealFor }: StallState) => sales[sealFor] ?? sales[firstSealFor(sales)];

export const sealPress = (view: ShopView, state: StallState): Ware["buy"] => {
  const { signIn, show } = state;
  const sale = sealSaleOf(view, state);
  if (!sale || !isSealSold(view) || sale.busy) return null;
  if (signIn) return () => signIn({ kind: "seal" });
  return view.canBuyNow ? view.inDollars(sale.target) : () => show("seal");
};

const sealWare = (view: ShopView, state: StallState): Ware => {
  const { owned, canBuyNow, sellsInDollars, questBonusPercent } = view;
  const rewards = purchaseItems({ kind: "seal" }, questBonusPercent);
  const sale = sealSaleOf(view, state);
  const inFragments = !sellsInDollars || (!canBuyNow && Boolean(sale?.spend));
  return {
    key: "seal",
    pictureUrl: SEAL_ART_URL,
    name: owned.seal ? words.shop.giftPass : words.shop.pass,
    holds: owned.seal ? words.shop.giftNote : words.shop.listed([`${rewards[0]!.figure}`, words.shop.bonusOf(null)]),
    price: inFragments
      ? formatCharge(nativeFragmentConstants.SEAL_FRAGMENTS)
      : words.fragmentsPage.price(SEAL_PRICE_CENTS),
    inFragments,
    buy: sealPress(view, state),
    waits: sale?.busy ?? null,
    inside: () => [
      read(words.shop.passOptional),
      ...insideLines(rewards),
      ...(state.signIn ? [] : sealPayment(view, state)),
    ],
  };
};

const sealPayment = (view: ShopView, state: StallState): UiChildren => {
  const { sales, fragments } = view;
  const sale = sealSaleOf(view, state);
  const price = nativeFragmentConstants.SEAL_FRAGMENTS;
  const isShort = fragments < price;
  return [
    sales.me &&
      sales.gift &&
      tabs({
        label: words.shop.pass,
        phone: false,
        frameless: true,
        chosen: state.sealFor,
        choose: state.chooseSealFor,
        choices: [
          { key: "me", label: words.shop.forMe },
          { key: "gift", label: words.shop.asGift },
        ],
      }),
    sales.me && sale === sales.gift && read(words.shop.giftNote),
    sale?.spend &&
      row(
        [
          button(words.shop.payFragments(price), () => void sale.spend?.(), {
            kind: "send",
            size: "small",
            iconUrl: iconUrl("fragment"),
            disabled: isShort,
            busy: sale.busy ?? undefined,
          }),
          isShort && read(words.shop.youHave(fragments), { shrink: true }),
        ],
        { gap: 12, align: "center" },
      ),
    view.sealFailure !== null && notice({ tint: "bad", line: view.sealFailure, urgent: true }),
  ];
};

const giftLine = ({ isPaid }: NonNullable<ShopView["gift"]>, { phone }: Room): UiBox => {
  const { title, onItsWay, line } = words.shop.firstPurchase;
  const told = notice({
    face: "washed",
    tint: "gold",
    iconUrl: iconUrl(troopSkinMeaning(GIFT_ARCHER_SKIN), 128),
    title,
    line: text(isPaid ? onItsWay : line, phone ? TYPE.tile : TYPE.label, TONE.ink, { lines: 2 }),
  });
  return { ...told, key: "gift", element: { tag: "div", attributes: { "data-shop-gift": "" } } };
};

const group = (word: string, inside: UiBox): UiBox =>
  column([paneGroup(word, [inside])], { key: word, pad: [6, 0, 0, 0] });

const laterPack = (packId: MomentPack, room: Room, { open, toggle }: StallState): UiBox => {
  const layout = layoutOf(room);
  const { state: name, line } = PLATE_LETTERS[layout];
  const isOpen = open === packId;
  return panel({
    key: packId,
    face: isOpen ? "fold" : "bare",
    align: "center",
    pad: [4, 0, 6, 0],
    press: () => toggle(packId),
    voice: "click",
    attributes: { "aria-expanded": String(isOpen), "data-later": packId },
    body: [
      image(shopPackArt(packId), LATER[layout].picture, { opacity: LATER_STRENGTH }),
      text(words.shop.packs[packId], name, TONE.ink, { lines: 1, align: "center", shrink: true }),
      text(words.fragmentsPage.price(SHOP_PACKS[packId].cents), line, TONE.gold, { lines: 1 }),
      text(words.shop.packOpensWhen[packId], line, TONE.muted, { lines: 2, align: "center" }),
    ],
  });
};

const laterPacks = ({ closedPacks, questBonusPercent }: ShopView, room: Room, state: StallState): UiBox => {
  const shown = closedPacks.find((packId) => packId === state.open);
  return cardGrid(
    closedPacks.map((packId) => laterPack(packId, room, state)),
    {
      width: room.width,
      across: LATER[layoutOf(room)].across,
      gap: CARD_GAP,
      fold: shown && {
        under: closedPacks.indexOf(shown),
        body: insideLines(purchaseItems({ kind: "pack", packId: shown }, questBonusPercent)),
      },
    },
  );
};

const bundleCards = (view: ShopView, room: Room): UiBox => {
  const { gap, picture, price, letters } = BUNDLE[layoutOf(room)];
  const width = (room.width - gap * (PRODUCTS.length - 1)) / PRODUCTS.length;
  return row(
    PRODUCTS.map((product) => {
      const { fragments, cents } = STORE_PRODUCTS[product];
      const ware = {
        name: words.fragmentsPage.pack(fragments),
        price: words.fragmentsPage.price(cents),
        buy: view.inDollars(fragments),
        waits: view.waitingFor(`fragments-${fragments}`),
      };
      return column(
        [
          image(fragmentBundleArt(product), picture),
          text(formatExact(fragments), letters, TONE.ink, { lines: 1 }),
          priceButton(ware, price),
        ],
        {
          key: product,
          width,
          gap: 6,
          align: "center",
          pad: [4, 0, 8, 0],
          element: { tag: "div", attributes: { "data-fragment-bundle": String(fragments) } },
        },
      );
    }),
    { key: "bundles", gap },
  );
};

export const itemPress = (view: ShopView, item: ShopItemKind, { signIn, show }: StallState): Ware["buy"] => {
  if (!view.buyItem || !view.items.includes(item) || view.waitingFor(`item-${item}`)) return null;
  return signIn ? () => signIn({ kind: "item", item }) : () => show(`item-${item}`);
};

const itemWare = (view: ShopView, kind: ShopItemKind, state: StallState): Ware => {
  const held = view.itemsHeld?.[kind];
  const holds = words.shop.itemDoes[kind];
  const { name, detail } = words.shop.items[kind];
  const payment = state.signIn || !view.buyItem ? null : () => state.payForItem(view, kind);
  return {
    key: `item-${kind}`,
    pictureUrl: iconUrl(shopItemMeaning(kind), 256),
    name,
    holds,
    saving: held ? words.shop.heldCount(held) : undefined,
    price: formatExact(SHOP_ITEM_PRICE[kind]),
    inFragments: true,
    buy: itemPress(view, kind, state),
    waits: view.waitingFor(`item-${kind}`),
    inside: () => [(detail !== holds || !payment) && read(detail), ...(payment?.() ?? [])],
  };
};

export const stallShelf = (view: ShopView, state: StallState, room: Room): UiBox[] => {
  const gift = view.gift ? [giftLine(view.gift, room)] : [];
  const items = view.items.map((kind) => itemWare(view, kind, state));
  if (!view.sellsInDollars) return [wareLines([sealWare(view, state), ...items], room, state)];
  if (view.tab === "packs")
    return [
      ...gift,
      wareLines(
        [
          ...view.moments.map((packId) => packWare(view, packId)),
          sealWare(view, state),
          ...(["Welcome", ...view.packs.filter((packId) => !view.moments.includes(packId as MomentPack))] as const).map(
            (packId) => packWare(view, packId),
          ),
        ],
        room,
        state,
      ),
      ...(view.closedPacks.length === 0 ? [] : [group(words.shop.milestonePacks, laterPacks(view, room, state))]),
    ];
  return [bundleCards(view, room), group(words.shop.tabs.items, wareLines(items, room, state))];
};

export const shelfHeight = (rows: readonly UiBox[], width: number): number =>
  rows.reduce((sum, each) => sum + sizeWithin(each, width).height, 0);

import { lordsShortTextOf } from "@/shell/value/ledger";
import type { LordsReading } from "@/shell/value/use-lords-balance";
import type { HudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { homeIcon, type HomeKind, type HomePaintingKind } from "@/ui/design-system/home-icons";
import { aspectMeaning } from "@/ui/design-system/icon-meaning";
import { realmAllegiance } from "@/ui/design-system/kit/order-emblem";
import { PRICE_FACES, type Price } from "@/ui/design-system/kit/price-faces";
import { words } from "@/ui/design-system/kit/words";
import type { FigureRoll } from "@/three/ui/figure-roll";
import { type AspectId, aspectName, formatShort, rankName, sharedWords } from "@bibliothecadao/types";

import type { StoreReading } from "../hud/status-strip";
import { FRONTIER_STORES, isMadeStore, isTroopStore, type StoreKind } from "../stores";
import type { RealmBag } from "../value/shop-items";
import { type CardCell, type RankUpView, type RealmCardView, storeCell } from "./realm-card";
import type { BaneCut } from "./bane-cut";
import { storeFigure } from "./use-store-figures";

export interface RealmRankUp {
  name: string;
  need?: Price;
  refusal?: string;
  sending: boolean;
  onUpgrade?: () => void;
}

export interface RealmCardFacts {
  name: string;
  sealed: boolean;
  kind: HomeKind;
  painting?: HomePaintingKind;
  level: number;
  aspect?: AspectId;
  orderId?: number;
  stores: readonly StoreReading[];
  fragments: number | null;
  lords: LordsReading | null;
  bag?: RealmBag;
  rankUp?: RealmRankUp;
  openStore?: StoreKind;
  storeCard?: UiNode;
  onStore?: (kind: StoreKind) => void;
  onShop?: () => void;
}

export const realmCardView = (
  facts: RealmCardFacts,
  look: HudLook,
  roll: FigureRoll,
  cut: BaneCut | undefined,
): RealmCardView => {
  const { stores, bag, rankUp, onShop } = facts;
  const { home, crest, aspect } = allegianceView(facts, look);
  return {
    name: facts.name,
    sealed: facts.sealed,
    home,
    crest,
    aspect,
    rank: rankName(facts.level),
    stores: [
      ...stores.filter(({ kind }) => !isTroopStore(kind)).map((store) => cellOf(store, facts, look, roll, cut)),
      fragmentsCell(facts, look),
      lordsCell(facts.lords, look),
    ],
    troops: stores.filter(({ kind }) => isTroopStore(kind)).map((store) => cellOf(store, facts, look, roll, cut)),
    bag: bag ? bagCells(bag, onShop) : [],
    storeCard: facts.storeCard,
    rankUp: rankUp && rankUpView(rankUp),
  };
};

const allegianceView = (
  { aspect, orderId, painting, kind, level }: RealmCardFacts,
  look: HudLook,
): Pick<RealmCardView, "home" | "crest" | "aspect"> => {
  const allegiance = realmAllegiance(orderId, aspect);
  const home = homeIcon(painting ?? kind, level);
  return {
    home,
    crest: {
      icon: aspect === undefined ? home : aspectMeaning(aspect),
      color: aspect === undefined ? look.tone.accent : look.aspect[aspect],
    },
    aspect: allegiance
      ? {
          icon: aspectMeaning(allegiance.aspect),
          name: aspectName(allegiance.aspect),
          tip: allegiance.order?.name,
        }
      : undefined,
  };
};

const cellOf = (
  store: StoreReading,
  { openStore, onStore }: RealmCardFacts,
  look: HudLook,
  roll: FigureRoll,
  cut: BaneCut | undefined,
): CardCell => {
  const { kind } = store;
  return storeCell(look, storeFigure(store, roll, cut), {
    name: FRONTIER_STORES[kind].word,
    open: openStore === kind,
    press: onStore && isMadeStore(kind) ? () => onStore(kind) : undefined,
  });
};

const fragmentsCell = ({ fragments, onShop }: RealmCardFacts, { tone }: HudLook): CardCell => ({
  key: "fragments",
  name: sharedWords.fragments.other,
  icon: "fragment",
  value: fragments === null ? sharedWords.unknown : formatShort(fragments),
  caption: { text: sharedWords.fragments.other, color: tone.gold },
  label: fragments === null ? sharedWords.fragments.other : words.shop.fragments(fragments),
  press: onShop,
  attributes: { "data-store": "fragments" },
});

const lordsCell = (lords: LordsReading | null, { tone }: HudLook): CardCell => {
  const held = typeof lords === "bigint" ? lordsShortTextOf(lords) : undefined;
  const failure = lords === "failed" ? { text: words.realmCard.noAnswer, color: tone.bad } : undefined;
  return {
    key: "lords",
    name: sharedWords.lords,
    icon: "lords",
    value: held ?? (lords === "reading" ? "…" : sharedWords.unknown),
    caption: failure ?? { text: sharedWords.lords, color: tone.muted },
    reading: failure,
    label:
      held !== undefined
        ? `${sharedWords.lords} ${held}`
        : lords === null
          ? sharedWords.lords
          : `${sharedWords.lords}: ${failure ? words.realmCard.lordsUnread : words.realmCard.lordsReading}`,
    attributes: { "data-store": "lords" },
  };
};

const bagCells = ({ items, sealed }: RealmBag, onShop: (() => void) | undefined): CardCell[] => [
  ...items.map(
    ({ kind, count }): CardCell => ({
      key: `bag-${kind}`,
      name: words.shop.itemName(kind),
      icon: shopItemMeaning(kind),
      value: formatShort(count),
      label: words.shop.itemCount(kind, count),
      press: onShop,
      attributes: { "data-bag-item": kind },
    }),
  ),
  ...(sealed
    ? [
        {
          key: "bag-seal",
          name: words.shop.sealHolder,
          icon: "final-seal",
          label: words.shop.sealHolder,
          press: onShop,
          attributes: { "data-bag-seal": "" },
        } as const,
      ]
    : []),
];

const rankUpView = ({ name, need, refusal, sending, onUpgrade }: RealmRankUp): RankUpView => {
  const line = `${words.upgrade} · ${name}`;
  return {
    name,
    need: need && { amount: formatShort(need.amount), icon: PRICE_FACES[need.of].icon },
    lockedLine: refusal ? `${line}: ${refusal}` : line,
    busy: sending ? words.upgrading : undefined,
    upgrade: onUpgrade,
  };
};

import { withSelectSound } from "@/audio/sound-cues";
import "./shop-offers.css";

import type { CSSProperties, ReactNode } from "react";
import {
  BEST_VALUE_PACK,
  packSavingsPercent,
  SHOP_PACK_PRICE_CENTS,
  type ShopItemKind,
  type ShopPackId,
} from "@bibliothecadao/eternum/game-client";
import { formatCharge, formatDollars, formatExact, STORE_PRODUCTS } from "@bibliothecadao/types";

import { fragmentBundleArt, shopItemMeaning, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import type { DirectPurchaseTarget } from "@/shell/shop/fragments-route";
import { Icon } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";

import { packContents, packHoldsSeveralKinds, type OfferItem } from "../value/shop-items";

export type ShopTab = keyof typeof words.shop.tabs;

export const SHOP_TABS = Object.keys(words.shop.tabs) as ShopTab[];

export const OfferNote = ({ line, tone }: { line: string; tone?: "good" | "bad" }) => (
  <span className="shop-offers__note" data-tone={tone}>
    {line}
  </span>
);

export const ShopOffers = ({ surface, children }: { surface: "app" | "hud"; children: ReactNode }) => (
  <div className="shop-offers" data-offer-surface={surface}>
    {children}
  </div>
);

export const OfferPair = ({ children }: { children: ReactNode }) => <div className="shop-offers__pair">{children}</div>;

export const OfferShelves = ({ children }: { children: ReactNode }) => (
  <div className="shop-offers__shelves">{children}</div>
);

export const OfferSection = ({
  title,
  cue,
  tiles,
  children,
}: {
  title: string;
  cue?: string;
  tiles?: number;
  children: ReactNode;
}) => (
  <section
    className="shop-offers__section"
    style={tiles === undefined ? undefined : ({ "--shelf-tiles": tiles } as CSSProperties)}
  >
    <header className="shop-offers__section-head">
      <h3 className="shop-offers__section-title">{title}</h3>
      {cue && <span className="shop-offers__section-cue">{cue}</span>}
    </header>
    {children}
  </section>
);

type DataAttributes = { [key: `data-${string}`]: string | undefined };

export const OfferShelf = ({ children, ...data }: { children: ReactNode } & DataAttributes) => (
  <div className="shop-offers__shelf" {...data}>
    {children}
  </div>
);

export type OfferPrice = { readonly dollars: number } | { readonly fragments: number };

export const offerTarget = {
  direct: (target: DirectPurchaseTarget) =>
    `${target.gift ? "gift:" : ""}${target.kind === "seal" ? "seal" : `pack:${target.packId}`}`,
  fragments: (fragments: number) => `fragments:${fragments}`,
  item: (kind: ShopItemKind) => `item:${kind}`,
};

export type OfferBuy = { readonly target: string; readonly onBuy: () => void; readonly disabled?: boolean };

const BuyCard = ({
  className,
  buy,
  children,
  ...data
}: { className: string; buy: OfferBuy | null; children: ReactNode } & DataAttributes) =>
  buy ? (
    <button
      type="button"
      className={className}
      data-offer-buy={buy.target}
      disabled={buy.disabled}
      onClick={withSelectSound(buy.onBuy)}
      {...data}
    >
      {children}
    </button>
  ) : (
    <div className={className} {...data}>
      {children}
    </div>
  );

export const PriceFigure = ({ price }: { price: OfferPrice }) =>
  "dollars" in price ? (
    <span>{formatDollars(price.dollars)}</span>
  ) : (
    <span className="shop-offers__price-fragments" aria-label={words.shop.fragments(price.fragments)}>
      <Icon name="fragment" size={18} />
      {formatCharge(price.fragments)}
    </span>
  );

const PriceTag = ({
  prices,
  gift,
  wasCents = null,
}: {
  prices: readonly OfferPrice[];
  gift: boolean;
  wasCents?: number | null;
}) =>
  prices.length > 0 && (
    <span className="shop-offers__price-tag" data-offer-price="">
      {gift && <span>{words.shop.giftShort}</span>}
      {prices.map((price) => (
        <PriceFigure key={"dollars" in price ? "dollars" : "fragments"} price={price} />
      ))}
      {wasCents !== null && <s className="shop-offers__was">{formatDollars(wasCents)}</s>}
    </span>
  );

const SaveBadge = ({ percent }: { percent: number }) => (
  <span className="shop-offers__save">{words.shop.saveBadge(percent)}</span>
);

const OwnedRibbon = () => (
  <span className="shop-offers__ribbon" data-tone="good">
    <Icon name="check" size={14} />
    {words.shop.owned}
  </span>
);

export const OfferCard = ({
  offer,
  title,
  art,
  perks,
  owned,
  savings,
  wasCents,
  prices,
  buy,
  note,
}: {
  offer: "seal" | ShopPackId;
  title: string;
  art: string;
  perks: readonly OfferItem[];
  owned: boolean;
  savings: number | null;
  wasCents: number | null;
  prices: readonly OfferPrice[];
  buy: OfferBuy | null;
  note?: ReactNode;
}) => (
  <BuyCard className="shop-offers__card" buy={buy} data-shop-offer={offer} data-owned={owned ? "" : undefined}>
    {owned ? (
      <OwnedRibbon />
    ) : (
      <span className="shop-offers__ribbon">
        {offer === BEST_VALUE_PACK ? words.shop.bestValue : words.shop.oncePerSeason}
      </span>
    )}
    <img className="shop-offers__card-art" src={art} alt="" />
    <span className="shop-offers__card-copy">
      <span className="shop-offers__card-title">{title}</span>
      <span className="shop-offers__perks">
        {perks.map((perk) => (
          <span key={perk.line} className="shop-offers__perk">
            <Icon name={perk.icon} size={26} />
            <span>{perk.line}</span>
          </span>
        ))}
      </span>
      {note}
    </span>
    <PriceTag prices={prices} gift={owned} wasCents={owned ? null : wasCents} />
    {!owned && savings !== null && <SaveBadge percent={savings} />}
  </BuyCard>
);

export const OfferTile = ({
  art,
  name,
  details,
  corner,
  ribbon,
  best,
  prices,
  buy,
  ...data
}: {
  art: ReactNode;
  name: ReactNode;
  details?: ReactNode;
  corner?: ReactNode;
  ribbon?: string;
  best?: boolean;
  prices: readonly OfferPrice[];
  buy: OfferBuy | null;
} & DataAttributes) => (
  <BuyCard className="shop-offers__tile" buy={buy} data-best={best ? "" : undefined} {...data}>
    {ribbon && (
      <span className="shop-offers__ribbon" data-tone="hot">
        {ribbon}
      </span>
    )}
    <span className="shop-offers__tile-frame">
      {art}
      {corner}
    </span>
    <span className="shop-offers__tile-name">{name}</span>
    {details}
    <PriceTag prices={prices} gift={false} />
  </BuyCard>
);

const PackContentChips = ({ packId }: { packId: ShopPackId }) => (
  <span className="shop-offers__chips">
    {packContents(packId).map(({ kind, count }) => (
      <span key={kind} className="shop-offers__chip" aria-label={words.shop.itemCount(kind, count)}>
        <Icon name={shopItemMeaning(kind)} size={16} />
        {words.shop.packCount(count)}
      </span>
    ))}
  </span>
);

export const PackTile = ({ packId, buy }: { packId: ShopPackId; buy: OfferBuy | null }) => {
  const savings = packSavingsPercent(packId);
  return (
    <OfferTile
      data-shop-pack={packId}
      art={<img className="shop-offers__tile-art" src={shopPackArt(packId)} alt="" loading="lazy" />}
      corner={savings !== null && <SaveBadge percent={savings} />}
      ribbon={packId === BEST_VALUE_PACK ? words.shop.bestValue : undefined}
      best={packId === BEST_VALUE_PACK}
      name={words.shop.packs[packId]}
      details={packHoldsSeveralKinds(packId) && <PackContentChips packId={packId} />}
      prices={[{ dollars: SHOP_PACK_PRICE_CENTS[packId] }]}
      buy={buy}
    />
  );
};

export const FragmentTile = ({ product, buy }: { product: keyof typeof STORE_PRODUCTS; buy: OfferBuy | null }) => {
  const { fragments, cents } = STORE_PRODUCTS[product];
  return (
    <OfferTile
      data-fragment-bundle={String(fragments)}
      art={<img className="shop-offers__tile-art" src={fragmentBundleArt(product)} alt="" loading="lazy" />}
      name={
        <span className="shop-offers__tile-amount">
          <Icon name="fragment" size={22} />
          {formatExact(fragments)}
        </span>
      }
      prices={[{ dollars: cents }]}
      buy={buy}
    />
  );
};

const RewardGrid = ({ rewards }: { rewards: readonly OfferItem[] }) => (
  <ul className="shop-offers__rewards">
    {rewards.map((reward) => (
      <li key={reward.label} className="shop-offers__reward">
        <Icon name={reward.icon} size={40} />
        <b>{reward.figure}</b>
        <small>{reward.label}</small>
      </li>
    ))}
  </ul>
);

export const CheckoutProduct = ({
  art,
  title,
  cents,
  rewards,
  note,
}: {
  art: string;
  title: string;
  cents: number;
  rewards: readonly OfferItem[];
  note?: string;
}) => (
  <div className="shop-offers shop-offers__checkout" data-offer-surface="app">
    <img className="shop-offers__checkout-art" src={art} alt="" />
    <div className="shop-offers__checkout-head">
      <h3 className="shop-offers__card-title">{title}</h3>
      <span className="shop-offers__price">{formatDollars(cents)}</span>
    </div>
    {note && <span className="shop-offers__gift-note">{note}</span>}
    <span className="shop-offers__section-cue">{words.shop.youGet}</span>
    <RewardGrid rewards={rewards} />
  </div>
);

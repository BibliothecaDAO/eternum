import "./shop-offers.css";

import type { ReactNode } from "react";
import type { ShopPackId } from "@bibliothecadao/eternum/game-client";
import { formatDollars, formatExact, type STORE_PRODUCTS } from "@bibliothecadao/types";

import { fragmentBundleArt, shopItemMeaning, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { SHOP_WORDS } from "@/ui/design-system/kit/words";

import {
  BEST_VALUE_PACK,
  packContents,
  packHoldsSeveralKinds,
  packSavingsPercent,
  type OfferItem,
} from "../value/shop-items";

export const ShopOffers = ({ surface, children }: { surface: "app" | "hud"; children: ReactNode }) => (
  <div className="shop-offers" data-offer-surface={surface}>
    {children}
  </div>
);

export const OfferPair = ({ children }: { children: ReactNode }) => <div className="shop-offers__pair">{children}</div>;

export const OfferSection = ({ title, cue, children }: { title: string; cue?: string; children: ReactNode }) => (
  <section className="shop-offers__section">
    <header className="shop-offers__section-head">
      <h3 className="shop-offers__section-title">{title}</h3>
      {cue && <span className="shop-offers__section-cue">{cue}</span>}
    </header>
    {children}
  </section>
);

export const OfferShelf = ({ children, ...data }: { children: ReactNode } & Record<`data-${string}`, string>) => (
  <ul className="shop-offers__shelf" {...data}>
    {children}
  </ul>
);

const SaveBadge = ({ percent }: { percent: number }) => (
  <span className="shop-offers__save">{SHOP_WORDS.saveBadge(percent)}</span>
);

const OwnedRibbon = () => (
  <span className="shop-offers__ribbon" data-tone="good">
    <Icon name="check" size={14} />
    {SHOP_WORDS.owned}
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
  actions,
  note,
}: {
  offer: "seal" | "Welcome";
  title: string;
  art: string;
  perks: readonly OfferItem[];
  owned: boolean;
  savings: number | null;
  wasCents: number | null;
  actions: ReactNode;
  note?: ReactNode;
}) => (
  <section className="shop-offers__card" data-shop-offer={offer} data-owned={owned ? "" : undefined}>
    {owned ? <OwnedRibbon /> : <span className="shop-offers__ribbon">{SHOP_WORDS.oncePerSeason}</span>}
    <img className="shop-offers__card-art" src={art} alt="" />
    <div className="shop-offers__card-copy">
      <h3 className="shop-offers__card-title">{title}</h3>
      <ul className="shop-offers__perks">
        {perks.map((perk) => (
          <li key={perk.line} className="shop-offers__perk">
            <Icon name={perk.icon} size={26} />
            <span>{perk.line}</span>
          </li>
        ))}
      </ul>
      <div className="shop-offers__actions">
        {actions}
        {!owned && wasCents !== null && <s className="shop-offers__was">{formatDollars(wasCents)}</s>}
      </div>
      {note}
    </div>
    {!owned && savings !== null && <SaveBadge percent={savings} />}
  </section>
);

const PackContentChips = ({ packId }: { packId: ShopPackId }) => (
  <span className="shop-offers__chips">
    {packContents(packId).map(({ kind, count }) => (
      <span key={kind} className="shop-offers__chip" aria-label={SHOP_WORDS.itemCount(kind, count)}>
        <Icon name={shopItemMeaning(kind)} size={16} />
        {SHOP_WORDS.bagCount(count)}
      </span>
    ))}
  </span>
);

export const PackTile = ({ packId, actions }: { packId: ShopPackId; actions: ReactNode }) => {
  const savings = packSavingsPercent(packId);
  const best = packId === BEST_VALUE_PACK;
  return (
    <li className="shop-offers__tile" data-shop-pack={packId} data-best={best ? "" : undefined}>
      {best && (
        <span className="shop-offers__ribbon" data-tone="hot">
          {SHOP_WORDS.bestValue}
        </span>
      )}
      <span className="shop-offers__tile-frame">
        <img className="shop-offers__tile-art" src={shopPackArt(packId)} alt="" loading="lazy" />
        {savings !== null && <SaveBadge percent={savings} />}
      </span>
      <span className="shop-offers__tile-name">{SHOP_WORDS.packs[packId]}</span>
      {packHoldsSeveralKinds(packId) && <PackContentChips packId={packId} />}
      <span className="shop-offers__tile-actions">{actions}</span>
    </li>
  );
};

export const FragmentTile = ({
  product,
  fragments,
  actions,
}: {
  product: keyof typeof STORE_PRODUCTS;
  fragments: number;
  actions: ReactNode;
}) => (
  <li className="shop-offers__tile" data-fragment-bundle={fragments}>
    <img className="shop-offers__tile-art" src={fragmentBundleArt(product)} alt="" loading="lazy" />
    <span className="shop-offers__tile-name shop-offers__tile-name--amount">
      <Icon name="fragment" size={22} />
      {formatExact(fragments)}
    </span>
    <span className="shop-offers__tile-actions">{actions}</span>
  </li>
);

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
    <span className="shop-offers__section-cue">{SHOP_WORDS.youGet}</span>
    <RewardGrid rewards={rewards} />
  </div>
);

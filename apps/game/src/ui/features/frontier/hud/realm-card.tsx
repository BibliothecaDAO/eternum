import { withSelectSound } from "@/audio/sound-cues";
import "./realm-card.css";

import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { homeIcon, type HomeKind, type HomePaintingKind } from "@/ui/design-system/home-icons";
import { Icon } from "@/ui/design-system/icon";
import { CardGrid, HudButton, HudIconButton } from "@/ui/design-system/kit/hud-elements";
import { RealmAspectLine } from "@/ui/design-system/kit/order-emblem";
import { PRICE_FACES, type Price } from "@/ui/design-system/kit/price-faces";
import { words } from "@/ui/design-system/kit/words";
import { useLandedValue } from "@/ui/motion/landing-hold";
import { TickNumber } from "@/ui/motion/tick-number";
import {
  sharedWords,
  aspectName,
  CATCH_UP_LEVEL,
  catchesUp,
  formatShort,
  rankName,
  type AspectId,
} from "@bibliothecadao/types";
import type { ReactNode } from "react";

import { lordsShortTextOf } from "@/shell/value/ledger";
import type { LordsReading } from "@/shell/value/use-lords-balance";

import { BaneFigure } from "../day/bane-mark";
import type { RealmBag } from "../value/shop-items";
import { FRONTIER_STORES, isMadeStore, isTroopStore, type StoreKind } from "../stores";
import { SealHolderMark } from "@/ui/shared/components/seal-holder-mark";

import { AspectMedallion } from "./realm-header-chip";
import { LandingDelta, STORE_TONES, storeLine, storeRateText, type StoreReading } from "./status-strip";

const CatchUpMark = () => {
  const line = words.realmCard.catchUpLine(rankName(CATCH_UP_LEVEL));
  return (
    <span className="frontier-realm-card__catch-up" data-catch-up="" title={line} aria-label={line}>
      <Icon name="arrow-up" size={14} />
      {words.realmCard.catchUp}
    </span>
  );
};

export interface RealmRankUp {
  name: string;
  need?: Price;
  refusal?: string;
  sending: boolean;
  onUpgrade?: () => void;
}

export const RealmCard = ({
  name,
  owner,
  kind,
  painting,
  level,
  rankUp,
  aspect,
  orderId,
  stores,
  fragments,
  lords,
  bag,
  openStore,
  storeCard,
  onStore,
  onShop,
  onHome,
  onClose,
}: {
  name: string;
  owner?: bigint;
  kind: HomeKind;
  painting?: HomePaintingKind;
  level: number;
  rankUp?: RealmRankUp;
  aspect?: AspectId;
  orderId?: number;
  stores: readonly StoreReading[];
  fragments: number | null;
  lords: LordsReading | null;
  bag?: RealmBag;
  openStore?: StoreKind;
  storeCard?: ReactNode;
  onStore?: (kind: StoreKind) => void;
  onShop?: () => void;
  onHome?: () => void;
  onClose?: () => void;
}) => (
  <section
    aria-label={words.realm}
    data-hud-part=""
    className="ui-popover frontier-cluster-card frontier-realm-card pointer-events-auto"
  >
    <header className="frontier-realm-card__head">
      <button
        type="button"
        className="frontier-realm-card__identity"
        aria-label={onHome ? words.showMyRealm : name}
        disabled={!onHome}
        onClick={onHome}
      >
        <AspectMedallion
          aspect={aspect}
          fallbackIcon={homeIcon(painting ?? kind, level)}
          tip={aspect !== undefined ? aspectName(aspect) : undefined}
          decorative={false}
          size="lg"
        />
        <span className="frontier-realm-card__text">
          <span className="frontier-realm-card__name">
            <span className="truncate">{name}</span>
            <SealHolderMark account={owner} size={20} />
          </span>
          <span className="frontier-realm-card__sub">
            <RealmAspectLine orderId={orderId} homeAspect={aspect} size={16} className="frontier-realm-card__aspect" />
            <span>{rankName(level)}</span>
            {catchesUp(level) && <CatchUpMark />}
          </span>
        </span>
      </button>
      {onClose && <HudIconButton icon="close" label={words.close} kind="quiet" size="sm" onClick={onClose} />}
    </header>
    <div role="group" aria-label={words.realmCard.stores} className="frontier-realm-card__stores">
      <CardGrid className="frontier-realm-card__cells">
        {stores
          .filter((store) => !isTroopStore(store.kind))
          .map((store) => (
            <li key={store.kind} data-store={store.kind}>
              <StoreCell store={store} open={openStore === store.kind} onOpen={onStore} />
            </li>
          ))}
        <li data-store="fragments">
          <Cell
            icon={<Icon name="fragment" size={30} />}
            value={fragments === null ? sharedWords.unknown : formatShort(fragments)}
            caption={sharedWords.fragments.other}
            tone="gold"
            label={fragments === null ? sharedWords.fragments.other : words.shop.fragments(fragments)}
            onPress={onShop}
          />
        </li>
        <li data-store="lords">
          <Cell
            icon={<Icon name="lords" size={30} />}
            value={lordsValue(lords)}
            caption={lords === "failed" ? words.realmCard.noAnswer : sharedWords.lords}
            tone={lords === "failed" ? "bad" : undefined}
            label={lordsLine(lords)}
          />
        </li>
      </CardGrid>
      <CardGrid className="frontier-realm-card__cells">
        {stores
          .filter((store) => isTroopStore(store.kind))
          .map((store) => (
            <li key={store.kind} data-store={store.kind} data-row="">
              <StoreCell store={store} troop open={openStore === store.kind} onOpen={onStore} />
            </li>
          ))}
      </CardGrid>
      {bag && <BagRow bag={bag} onShop={onShop} />}
    </div>
    {storeCard}
    {rankUp && <NextRank rankUp={rankUp} />}
  </section>
);

const BagRow = ({ bag, onShop }: { bag: RealmBag; onShop?: () => void }) => (
  <CardGrid className="frontier-realm-card__cells" aria-label={words.realmCard.bag} data-realm-bag="">
    {bag.items.map(({ kind, count }) => (
      <li key={kind} data-bag-item={kind} data-row="">
        <Cell
          icon={<Icon name={shopItemMeaning(kind)} size={28} />}
          value={formatShort(count)}
          label={words.shop.itemCount(kind, count)}
          onPress={onShop}
        />
      </li>
    ))}
    {bag.sealed && (
      <li data-bag-seal="" data-row="">
        <Cell icon={<Icon name="final-seal" size={28} />} label={words.shop.sealHolder} onPress={onShop} />
      </li>
    )}
  </CardGrid>
);

const StoreCell = ({
  store,
  troop = false,
  open = false,
  onOpen,
}: {
  store: StoreReading;
  troop?: boolean;
  open?: boolean;
  onOpen?: (kind: StoreKind) => void;
}) => {
  const rate = storeRateText(store);
  return (
    <>
      <LandingDelta target={store.flyTarget} />
      <Cell
        icon={
          <span data-fly-target={store.flyTarget} className="inline-flex">
            <Icon name={FRONTIER_STORES[store.kind].icon} size={troop ? 28 : 30} />
          </span>
        }
        value={<StoreValue store={store} />}
        caption={
          rate ? (
            <BaneFigure figure="production">{rate}</BaneFigure>
          ) : troop ? undefined : (
            FRONTIER_STORES[store.kind].word
          )
        }
        tone={rate ? "good" : undefined}
        label={storeLine(store)}
        open={open}
        onPress={onOpen && isMadeStore(store.kind) ? () => onOpen(store.kind) : undefined}
      />
    </>
  );
};

const StoreValue = ({ store }: { store: StoreReading }) => {
  const shown = useLandedValue(store.flyTarget, store.amount);
  return (
    <span className={STORE_TONES[store.tone].text}>
      {shown === undefined ? sharedWords.unknown : <TickNumber value={shown} format={formatShort} />}
    </span>
  );
};

const Cell = ({
  icon,
  value,
  caption,
  tone,
  label,
  open,
  onPress,
}: {
  icon: ReactNode;
  value?: ReactNode;
  caption?: ReactNode;
  tone?: "good" | "gold" | "bad";
  label: string;
  open?: boolean;
  onPress?: () => void;
}) => {
  const face = (
    <>
      {icon}
      <span className="frontier-realm-card__figures">
        {value !== undefined && <b className="frontier-realm-card__value">{value}</b>}
        {caption && (
          <span className="frontier-realm-card__caption" data-tone={tone}>
            {caption}
          </span>
        )}
      </span>
    </>
  );
  return onPress ? (
    <button
      type="button"
      className="frontier-realm-card__cell"
      aria-label={label}
      aria-expanded={open}
      data-open={open ? "true" : undefined}
      data-tip={label}
      onClick={withSelectSound(onPress)}
    >
      {face}
    </button>
  ) : (
    <span role="img" className="frontier-realm-card__cell" aria-label={label} data-tip={label}>
      {face}
    </span>
  );
};

const NextRank = ({ rankUp }: { rankUp: RealmRankUp }) => (
  <footer className="frontier-realm-card__next">
    <span className="frontier-realm-card__next-line">
      {words.realmCard.nextRank} <b>{rankUp.name}</b>
    </span>
    {rankUp.onUpgrade ? (
      <HudButton
        kind="primary"
        size="sm"
        icon="upgrade"
        data-realm-castle=""
        busy={rankUp.sending ? words.upgrading : undefined}
        onClick={rankUp.onUpgrade}
      >
        {words.upgrade}
      </HudButton>
    ) : (
      <span
        role="img"
        data-realm-castle=""
        className="frontier-realm-card__locked"
        aria-label={lockedLine(rankUp)}
        data-tip={lockedLine(rankUp)}
      >
        <Icon name="lock" size={16} />
        {rankUp.need ? (
          <>
            {words.realmCard.needs} {formatShort(rankUp.need.amount)}
            {PRICE_FACES[rankUp.need.of].icon && <Icon name={PRICE_FACES[rankUp.need.of].icon!} size={18} />}
          </>
        ) : (
          words.upgrade
        )}
      </span>
    )}
  </footer>
);

const lockedLine = ({ name, refusal }: RealmRankUp) =>
  refusal ? `${words.upgrade} · ${name}: ${refusal}` : `${words.upgrade} · ${name}`;

const lordsValue = (lords: LordsReading | null) =>
  typeof lords === "bigint" ? (
    lordsShortTextOf(lords)
  ) : lords === "reading" ? (
    <span className="ui-spinner" aria-hidden="true" />
  ) : (
    sharedWords.unknown
  );

const lordsLine = (lords: LordsReading | null) =>
  lords === null
    ? sharedWords.lords
    : typeof lords === "bigint"
      ? `${sharedWords.lords} ${lordsShortTextOf(lords)}`
      : `${sharedWords.lords}: ${lords === "failed" ? words.realmCard.lordsUnread : words.realmCard.lordsReading}`;

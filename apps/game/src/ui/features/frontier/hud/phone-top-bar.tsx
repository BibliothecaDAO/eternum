import "./phone-hud.css";

import { Icon } from "@/ui/design-system/icon";
import { SheetDock } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { useLandedValue } from "@/ui/motion/landing-hold";
import { TickNumber } from "@/ui/motion/tick-number";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { sharedWords, formatShort } from "@bibliothecadao/types";
import type { ReactNode } from "react";

import { FRONTIER_STORES, type StoreKind } from "../stores";
import { FrontierDayClock } from "./day-pill";
import { useStoreReadings } from "./frontier-strip";
import { pickStores } from "./header-stores";
import { LandingDelta, STORE_TONES, storeLine, type StoreReading } from "./status-strip";
import { SealHolderMark } from "@/ui/shared/components/seal-holder-mark";

const BAR_STORE_KINDS: readonly StoreKind[] = ["essence", "labor", "wheat"];

type Stocks = {
  stores: readonly StoreReading[];
  realmName?: string | null;
  realmOwner?: bigint;
  realmOpen?: boolean;
  onOpenRealm?: () => void;
};

export const FrontierTopBar = ({
  rules,
  realm,
  stocks,
  onOpenToday,
  ...view
}: Omit<TopBarViewProps, "clock" | "stocks"> & {
  rules: ExpeditionRules;
  realm: NativeRows["Structure"] | null;
  stocks: Omit<Stocks, "stores">;
  onOpenToday: () => void;
}) => (
  <TopBarView
    {...view}
    stocks={{ ...stocks, stores: useStoreReadings(realm, rules) }}
    clock={<FrontierDayClock rules={rules} compact open={Boolean(view.todayCard)} onOpenToday={onOpenToday} />}
  />
);

type TopBarMenu = {
  open?: boolean;
  dot?: string;
  onOpen: () => void;
};

type Fragments = {
  held: number | null;
  open: boolean;
  onShop: () => void;
};

type TopBarViewProps = {
  stocks: Stocks;
  fragments?: Fragments;
  clock: ReactNode;
  menu?: TopBarMenu;
  quest?: ReactNode;
  questCard?: ReactNode;
  notice?: ReactNode;
  spectatorChip?: ReactNode;
  realmCard?: ReactNode;
  todayCard?: ReactNode;
};

export const TopBarView = ({
  stocks,
  fragments,
  clock,
  menu,
  quest,
  questCard,
  notice,
  spectatorChip,
  realmCard,
  todayCard,
}: TopBarViewProps) => (
  <div className="frontier-phone-top">
    <div className="frontier-phone-top__row">
      <div className="ui-popover frontier-bar pointer-events-auto">
        <StockChips {...stocks} />
        {fragments && <FragmentsChip {...fragments} />}
        <div className="frontier-bar__day">{clock}</div>
        {menu && <PhoneMenuButton {...menu} />}
      </div>
    </div>
    {realmCard ?? (todayCard && <TodayUnderBar card={todayCard} />) ?? (
      <div data-map-cluster className="frontier-phone-float">
        <div className="frontier-phone-float__lead">
          {notice}
          {spectatorChip}
        </div>
        {quest && (
          <div className="frontier-phone-float__quest">
            {questCard}
            {quest}
          </div>
        )}
      </div>
    )}
  </div>
);

const PhoneMenuButton = ({ open = false, dot, onOpen }: TopBarMenu) => (
  <button
    type="button"
    aria-label={words.menu}
    aria-current={open ? "page" : undefined}
    aria-expanded={open}
    data-hud-menu=""
    data-hud-part=""
    className="frontier-menu-btn"
    onClick={onOpen}
  >
    <Icon name="menu" size={18} loading="eager" decoding="sync" />
    {dot && <span className="frontier-menu-btn__dot" data-dot="" aria-label={dot} />}
  </button>
);

const FragmentsChip = ({ held, open, onShop }: Fragments) => {
  const line = held === null ? sharedWords.fragments.other : words.shop.fragments(held);
  return (
    <button
      type="button"
      aria-label={line}
      aria-expanded={open}
      data-tip={line}
      data-store="fragments"
      data-hud-part=""
      className="frontier-fragments-chip"
      onClick={onShop}
    >
      <Icon name="fragment" size={20} />
      <span className="frontier-stock-chip__value">{held === null ? sharedWords.unknown : formatShort(held)}</span>
      <span className="frontier-fragments-chip__plus" aria-hidden="true">
        <Icon name="plus" size={10} />
      </span>
    </button>
  );
};

const TodayUnderBar = ({ card }: { card: ReactNode }) => (
  <div className="frontier-phone-today">
    <SheetDock.Provider value={null}>{card}</SheetDock.Provider>
  </div>
);

const StockChips = ({ stores, realmName, realmOwner, realmOpen = false, onOpenRealm }: Stocks) => {
  const chips = [
    <SealHolderMark key="seal" account={realmOwner} size={20} />,
    ...pickStores(stores, BAR_STORE_KINDS).map((store) => <StockChip key={store.kind} store={store} />),
  ];
  return onOpenRealm && realmName ? (
    <button
      type="button"
      aria-label={realmName}
      aria-expanded={realmOpen}
      className="frontier-stock-chips"
      onClick={onOpenRealm}
    >
      {chips}
    </button>
  ) : (
    <div role="group" aria-label="Stores" className="frontier-stock-chips">
      {chips}
    </div>
  );
};

const StockChip = ({ store }: { store: StoreReading }) => {
  const shown = useLandedValue(store.flyTarget, store.amount);
  const line = storeLine(store);
  return (
    <span data-store={store.kind} role="img" aria-label={line} data-tip={line} className="frontier-stock-chip">
      <LandingDelta target={store.flyTarget} />
      <span data-fly-target={store.flyTarget} className="frontier-stock-chip__icon">
        <Icon name={FRONTIER_STORES[store.kind].icon} size={20} />
      </span>
      <span className={`frontier-stock-chip__value ${STORE_TONES[store.tone].text}`}>
        {shown === undefined ? sharedWords.unknown : <TickNumber value={shown} format={formatShort} />}
      </span>
    </span>
  );
};

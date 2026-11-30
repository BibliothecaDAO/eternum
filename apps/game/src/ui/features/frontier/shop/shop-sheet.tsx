import "./shop-sheet.css";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import type { Account } from "starknet";
import { configManager, readLaborBonus, readSeasonPass } from "@bibliothecadao/eternum";
import {
  nativeFragmentConstants,
  questBonusPercent,
  SEAL_EARN_BACK_DAYS,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_PRICE_CENTS,
  type NativeRows,
  type ShopItemKind,
  type ShopPackId,
} from "@bibliothecadao/eternum/game-client";
import {
  bundleForFragments,
  FRAGMENT_CENTS,
  formatCharge,
  formatDollars,
  formatDuration,
  formatShort,
} from "@bibliothecadao/types";
import { useGame } from "@/hooks/context/game-context";
import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { invalidateGiftedSealCodes, useGiftedSealCodes, type GiftedSealCode } from "@/shell/play/gifted-seal-codes";
import { useRedeemSealCode } from "@/shell/play/seal-code";
import { GiftedSealCodesList, type GiftedSealCodesSurface } from "@/shell/shop/gifted-seal-codes-list";
import { shopItemMeaning, shopPackMeaning, WELCOME_PACK_HERO_URL } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import {
  HudButton,
  HudChip,
  HudField,
  HudNotice,
  HudRow,
  HudSheet,
  HudTabs,
} from "@/ui/design-system/kit/hud-elements";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { FRAGMENTS_PAGE_WORDS, REALM, SEAL_CODE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";
import { parsePlayRoute } from "@/play/navigation/play-route";
import type { DirectPurchaseTarget } from "@/shell/shop/fragments-route";
import { DEFAULT_FRAGMENT_BUNDLE, SHOP_RETURN, useInGameShopCheckoutStore } from "@/shell/shop/in-game-checkout-store";
import { SEASON_ONE_REALM_SKINS, SeasonOneSkins } from "@/shell/shop/season-one-skins";
import { toast } from "@/ui/features/event-feed/notify";
import { playOnApplied } from "@/audio/sound-cues";

import { useFragmentCommandEnabled, useFragmentsHeld, useFragmentsSold } from "../value/fragments";
import {
  packSavingsPercent,
  readAccountItems,
  readGiftSealPurchaseCount,
  readPackClaimed,
  readQuestBoostExpiresAt,
  REPEATABLE_SHOP_PACKS,
  shopPackDetail,
  welcomePackSummary,
} from "../value/shop-items";

const SHOP_MODELS = [
  "Seal",
  "QuestRules",
  "SliceRules",
  "SettledRealm",
  "AccountItem",
  "PackClaimed",
  "QuestBoost",
  "GiftSealPurchase",
] as const;
const PASS_PRICE = nativeFragmentConstants.SEAL_FRAGMENTS;
const SEAL_DAILY_DRIP = nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS;
const PASS_KEY = 0;
const GIFT_KEY = 1;
const ITEM_ACTION_KEY = 3;

type ShopTab = keyof typeof SHOP_WORDS.tabs;
type ShopTabContext = { showSupplies: boolean; showPacks: boolean; showPass: boolean };
const SHOP_TAB_VISIBLE: Record<ShopTab, (context: ShopTabContext) => boolean> = {
  featured: () => true,
  supplies: ({ showSupplies }) => showSupplies,
  packs: ({ showPacks }) => showPacks,
  seal: ({ showPass }) => showPass,
};
const isShopTab = (key: string): key is ShopTab => Object.hasOwn(SHOP_TAB_VISIBLE, key);
const SHOP_TABS: readonly ShopTab[] = Object.keys(SHOP_WORDS.tabs).filter(isShopTab);
const BUNDLE_PACKS = REPEATABLE_SHOP_PACKS.filter((packId) => packId !== "Expedition");

const HUD_GIFT_SURFACE: GiftedSealCodesSurface = {
  kind: "hud",
  heading: (title) => <span className="text-hud-label text-hud-muted">{title}</span>,
  chip: (tone, text) => <HudChip tone={tone}>{text}</HudChip>,
  action: (kind, label, onClick) => (
    <HudButton kind={kind} size="sm" onClick={onClick}>
      {label}
    </HudButton>
  ),
  notice: (line) => <HudNotice tone="bad" line={line} />,
};

export type PassState = { held: true } | { held: false; buying: boolean; onBuy: (() => void) | null };

export interface ShopViewProps {
  fragments: number;
  pass: PassState | null;
  questBonus: number | null;
  bonusHeld: string | null;
  bag: Record<ShopItemKind, number>;
  welcomeClaimed: boolean;
  boostSecondsLeft: number;
  buyingItem: ShopItemKind | null;
  gifting: boolean;
  gifts: readonly GiftedSealCode[];
  onBuyItem: ((kind: ShopItemKind) => void) | null;
  onDirectCheckout: (target: DirectPurchaseTarget) => void;
  onBuyGiftSeal: (() => void) | null;
  code: ReactNode;
  onGetFragments: () => void;
  onClose: () => void;
}

export const ShopSheet = ({ realm, onClose }: { realm: NativeRows["Structure"]; onClose: () => void }) => {
  const sold = useFragmentsSold();
  const reading = useShopReading(realm);
  const openShopCheckout = useOpenShopCheckout();
  if (!sold) {
    return <ShopClosedView fragments={reading?.fragments ?? null} code={<ShopCodeField />} onClose={onClose} />;
  }
  return (
    reading && (
      <ShopView
        {...reading}
        code={<ShopCodeField />}
        onGetFragments={() => openShopCheckout()}
        onDirectCheckout={(target) => openShopCheckout(target)}
        onClose={onClose}
      />
    )
  );
};

const FragmentsBalanceChip = ({ fragments }: { fragments: number }) => (
  <HudChip icons={["fragment"]} label={SHOP_WORDS.fragments(fragments)}>
    {formatShort(fragments)}
  </HudChip>
);

const ShopClosedView = ({
  fragments,
  code,
  onClose,
}: {
  fragments: number | null;
  code: ReactNode;
  onClose: () => void;
}) => (
  <HudSheet
    label={SHOP_WORDS.title}
    beside={fragments !== null && fragments > 0 ? <FragmentsBalanceChip fragments={fragments} /> : undefined}
    onClose={onClose}
    openSound="shop.open"
  >
    <section data-shop="closed" className="flex flex-col gap-2">
      <HudRow
        lead={<Icon name="fragment" size={32} />}
        title={FRAGMENTS_PAGE_WORDS.closedTitle}
        detail={FRAGMENTS_PAGE_WORDS.closedLine}
      />
      {code}
    </section>
  </HudSheet>
);

export const ShopView = ({
  fragments,
  pass,
  questBonus,
  bonusHeld,
  bag,
  welcomeClaimed,
  boostSecondsLeft,
  buyingItem,
  gifting,
  gifts,
  onBuyItem,
  onDirectCheckout,
  onBuyGiftSeal,
  code,
  onGetFragments,
  onClose,
}: ShopViewProps) => {
  const [selectedTab, setSelectedTab] = useState<ShopTab>("featured");
  const webCheckout = allowsWebCheckout();
  const hasBagItems = SHOP_ITEM_KINDS.some((kind) => bag[kind] > 0);
  const showSupplies = onBuyItem !== null || hasBagItems;
  const showPacks = webCheckout || welcomeClaimed || boostSecondsLeft > 0;
  const showPass =
    pass === null || pass.held || pass.onBuy !== null || webCheckout || onBuyGiftSeal !== null || gifts.length > 0;
  const tabContext: ShopTabContext = { showSupplies, showPacks, showPass };
  const visibleTabs = SHOP_TABS.filter((tab) => SHOP_TAB_VISIBLE[tab](tabContext));
  const activeTab = visibleTabs.includes(selectedTab) ? selectedTab : "featured";
  const buyPack = (packId: ShopPackId) => onDirectCheckout({ kind: "pack", packId });
  const buySealDirect = () => onDirectCheckout({ kind: "seal" });
  const showCode = Boolean(pass && !pass.held);
  const expeditionInGrid = webCheckout && onBuyItem !== null;

  return (
    <HudSheet
      label={SHOP_WORDS.title}
      beside={<ShopHeaderActions fragments={fragments} webCheckout={webCheckout} onGetFragments={onGetFragments} />}
      onClose={onClose}
      openSound="shop.open"
    >
      <div className="shop-vault" data-shop-vault={activeTab}>
        <div className="shop-vault-tabs" data-shop-tabs="">
          <HudTabs
            size="sm"
            value={activeTab}
            onChange={setSelectedTab}
            tabs={visibleTabs.map((tab) => ({ key: tab, label: SHOP_WORDS.tabs[tab] }))}
          />
        </div>

        {activeTab === "featured" && (
          <>
            {showPass && (
              <SealHeroCard
                compact
                pass={pass}
                fragments={fragments}
                questBonus={questBonus}
                bonusHeld={bonusHeld}
                gifting={gifting}
                gifts={gifts}
                webCheckout={webCheckout}
                onDirectBuy={buySealDirect}
                onBuyGiftSeal={onBuyGiftSeal}
              />
            )}
            {onBuyItem && (
              <SuppliesGrid
                fragments={fragments}
                bag={bag}
                buyingItem={buyingItem}
                onBuyItem={onBuyItem}
                featuredExpedition={expeditionInGrid ? () => buyPack("Expedition") : null}
                cue={SHOP_WORDS.instantToBag}
              />
            )}
            {showPacks && (
              <ValuePacksStrip
                questBonus={questBonus}
                welcomeClaimed={welcomeClaimed}
                boostSecondsLeft={boostSecondsLeft}
                webCheckout={webCheckout}
                bundles={expeditionInGrid ? BUNDLE_PACKS : REPEATABLE_SHOP_PACKS}
                onBuyWelcome={() => buyPack("Welcome")}
                onBuyPack={buyPack}
              />
            )}
            {showCode && code}
          </>
        )}

        {activeTab === "supplies" && (
          <>
            {showSupplies && <BagStrip bag={bag} />}
            {onBuyItem && (
              <SuppliesGrid
                fragments={fragments}
                bag={bag}
                buyingItem={buyingItem}
                onBuyItem={onBuyItem}
                featuredExpedition={null}
                cue={SHOP_WORDS.fragmentsOnly}
              />
            )}
            <FragmentsTopUpRow fragments={fragments} webCheckout={webCheckout} onGetFragments={onGetFragments} />
          </>
        )}

        {activeTab === "packs" && (
          <>
            {showPacks && (
              <WelcomePackCard
                layout="banner"
                questBonus={questBonus}
                claimed={welcomeClaimed}
                boostSecondsLeft={boostSecondsLeft}
                webCheckout={webCheckout}
                onBuy={() => buyPack("Welcome")}
              />
            )}
            {webCheckout && <PacksListSection onDirectBuyPack={buyPack} />}
          </>
        )}

        {activeTab === "seal" && (
          <>
            {showPass && (
              <SealHeroCard
                compact={false}
                pass={pass}
                fragments={fragments}
                questBonus={questBonus}
                bonusHeld={bonusHeld}
                gifting={gifting}
                gifts={gifts}
                webCheckout={webCheckout}
                onDirectBuy={buySealDirect}
                onBuyGiftSeal={onBuyGiftSeal}
              />
            )}
            {showCode && code}
          </>
        )}
      </div>
    </HudSheet>
  );
};

const ShopHeaderActions = ({
  fragments,
  webCheckout,
  onGetFragments,
}: {
  fragments: number;
  webCheckout: boolean;
  onGetFragments: () => void;
}) => (
  <div className="shop-vault-head">
    <FragmentsBalanceChip fragments={fragments} />
    {webCheckout && (
      <button
        type="button"
        className="shop-vault-get"
        data-shop-get-fragments=""
        aria-label={FRAGMENTS_PAGE_WORDS.title}
        onClick={onGetFragments}
      >
        {SHOP_WORDS.getFragmentsShort}
      </button>
    )}
  </div>
);

const SealHeroCard = ({
  compact,
  pass,
  fragments,
  questBonus,
  bonusHeld,
  gifting,
  gifts,
  webCheckout,
  onDirectBuy,
  onBuyGiftSeal,
}: {
  compact: boolean;
  pass: PassState | null;
  fragments: number;
  questBonus: number | null;
  bonusHeld: string | null;
  gifting: boolean;
  gifts: readonly GiftedSealCode[];
  webCheckout: boolean;
  onDirectBuy: () => void;
  onBuyGiftSeal: (() => void) | null;
}) => {
  const held = pass?.held === true;
  const fullGiftButton = pass !== null && onBuyGiftSeal !== null && (
    <HudButton
      kind="secondary"
      size="sm"
      icon="final-seal"
      data-buy-gift-seal=""
      disabled={fragments < PASS_PRICE}
      busy={gifting ? SHOP_WORDS.gifting : undefined}
      onClick={onBuyGiftSeal}
    >
      {SHOP_WORDS.giftPass} · {formatCharge(PASS_PRICE)}
    </HudButton>
  );

  return (
    <section data-shop="pass" data-held={held ? "" : undefined} className="shop-vault-seal">
      <div className="shop-vault-seal__head">
        <Icon name="final-seal" size={38} />
        <div className="shop-vault-seal__copy">
          <div className="shop-vault-seal__title-row">
            <span className="shop-vault-seal__title">{held ? SHOP_WORDS.held : SHOP_WORDS.pass}</span>
            <HudChip tone="gold">{SHOP_WORDS.founderBadge}</HudChip>
          </div>
          <div className="shop-vault-seal__perks">
            <span className="text-hud-label text-hud-good">
              {SHOP_WORDS.sealDailyDrip(SEAL_DAILY_DRIP)}
              {questBonus !== null ? ` · ${SHOP_WORDS.questBonus(questBonus)}` : ""}
            </span>
            <span className="text-hud-label text-hud-muted">
              {SHOP_WORDS.skinsIncluded(SEASON_ONE_REALM_SKINS.length)} · {SHOP_WORDS.sealPaysNext(SEAL_EARN_BACK_DAYS)}
            </span>
            {!compact && !held && <span className="text-hud-label text-hud-muted">{SHOP_WORDS.passFor}</span>}
          </div>
        </div>
      </div>

      <div className={compact ? "shop-vault-seal__skins shop-vault-seal__skins--desktop" : "shop-vault-seal__skins"}>
        <SeasonOneSkins surface="hud" />
      </div>

      {!held && bonusHeld !== null && <HudNotice tone="good" line={SHOP_WORDS.bonusHeld(bonusHeld)} />}

      {held ? (
        fullGiftButton
      ) : pass ? (
        <SealActionRow
          pass={pass}
          fragments={fragments}
          webCheckout={webCheckout}
          gifting={gifting}
          onDirectBuy={onDirectBuy}
          onBuyGiftSeal={onBuyGiftSeal}
        />
      ) : null}

      {gifts.length > 0 && <GiftedSealCodesList gifts={gifts} surface={HUD_GIFT_SURFACE} />}
    </section>
  );
};

const SealActionRow = ({
  pass,
  fragments,
  webCheckout,
  gifting,
  onDirectBuy,
  onBuyGiftSeal,
}: {
  pass: Extract<PassState, { held: false }>;
  fragments: number;
  webCheckout: boolean;
  gifting: boolean;
  onDirectBuy: () => void;
  onBuyGiftSeal: (() => void) | null;
}) => {
  if (!pass.onBuy && !webCheckout && !onBuyGiftSeal) return null;
  const more = Math.max(0, PASS_PRICE - fragments);
  const bundle = more > 0 ? bundleForFragments(more) : null;
  return (
    <div className="shop-vault-seal__foot">
      <div className="shop-vault-seal__actions">
        {pass.onBuy && (
          <HudButton
            kind="primary"
            size="sm"
            icon="fragment"
            data-buy-seal-fragments=""
            disabled={more > 0}
            busy={pass.buying ? SHOP_WORDS.getting : undefined}
            onClick={pass.onBuy}
          >
            {formatCharge(PASS_PRICE)} · {SHOP_WORDS.getSealShort}
          </HudButton>
        )}
        {webCheckout && (
          <HudButton kind="secondary" size="sm" data-buy-seal-direct="" onClick={onDirectBuy}>
            {formatDollars(SEAL_PRICE_CENTS)}
          </HudButton>
        )}
        {onBuyGiftSeal && (
          <HudButton
            kind="secondary"
            size="sm"
            data-buy-gift-seal=""
            aria-label={SHOP_WORDS.giftPass}
            disabled={fragments < PASS_PRICE}
            busy={gifting ? SHOP_WORDS.gifting : undefined}
            onClick={onBuyGiftSeal}
          >
            {SHOP_WORDS.giftShort}
          </HudButton>
        )}
      </div>
      {pass.onBuy && bundle && (
        <span data-shop-short className="text-hud-label text-hud-muted">
          {SHOP_WORDS.short(fragments, bundle.fragments, bundle.cents)}
        </span>
      )}
    </div>
  );
};

const SuppliesGrid = ({
  fragments,
  bag,
  buyingItem,
  onBuyItem,
  featuredExpedition,
  cue,
}: {
  fragments: number;
  bag: Record<ShopItemKind, number>;
  buyingItem: ShopItemKind | null;
  onBuyItem: (kind: ShopItemKind) => void;
  featuredExpedition: (() => void) | null;
  cue: string;
}) => (
  <section data-shop-items="" className="shop-sheet-section">
    <div className="shop-sheet-section__head">
      <span className="shop-vault-eyebrow">{SHOP_WORDS.suppliesHeading}</span>
      <span className="text-hud-label text-hud-muted">{cue}</span>
    </div>
    <div className="shop-vault-grid">
      {SHOP_ITEM_KINDS.map((kind) => (
        <SupplyTile
          key={kind}
          kind={kind}
          held={bag[kind]}
          fragments={fragments}
          buying={buyingItem === kind}
          busyAny={buyingItem !== null}
          onBuy={() => onBuyItem(kind)}
        />
      ))}
      {featuredExpedition && <FeaturedExpeditionTile onBuy={featuredExpedition} />}
    </div>
  </section>
);

const SupplyTile = ({
  kind,
  held,
  fragments,
  buying,
  busyAny,
  onBuy,
}: {
  kind: ShopItemKind;
  held: number;
  fragments: number;
  buying: boolean;
  busyAny: boolean;
  onBuy: () => void;
}) => {
  const price = SHOP_ITEM_PRICE[kind];
  return (
    <div data-shop-item={kind} className="shop-vault-tile">
      {held > 0 && (
        <span className="shop-vault-tile__badge shop-vault-tile__badge--owned" aria-label={SHOP_WORDS.ownedCount(held)}>
          {SHOP_WORDS.bagCount(held)}
        </span>
      )}
      <Icon name={shopItemMeaning(kind)} size={36} />
      <span className="shop-vault-tile__name">{SHOP_WORDS.items[kind].name}</span>
      <span className="shop-vault-tile__detail">{SHOP_WORDS.items[kind].detail}</span>
      <div className="shop-vault-tile__cta">
        <HudButton
          kind="secondary"
          size="sm"
          icon="fragment"
          data-buy-item={kind}
          disabled={fragments < price || busyAny}
          busy={buying ? SHOP_WORDS.buying : undefined}
          onClick={onBuy}
        >
          {formatCharge(price)}
        </HudButton>
      </div>
    </div>
  );
};

const FeaturedExpeditionTile = ({ onBuy }: { onBuy: () => void }) => {
  const cents = SHOP_PACK_PRICE_CENTS.Expedition;
  const savings = packSavingsPercent("Expedition");
  return (
    <div data-shop-pack="Expedition" className="shop-vault-tile shop-vault-tile--featured">
      {savings !== null && (
        <span className="shop-vault-tile__badge shop-vault-tile__badge--save">{SHOP_WORDS.saveBadge(savings)}</span>
      )}
      <Icon name={shopPackMeaning("Expedition")} size={36} />
      <span className="shop-vault-tile__name">{SHOP_WORDS.packs.Expedition}</span>
      <span className="shop-vault-tile__detail">{shopPackDetail("Expedition")}</span>
      <div className="shop-vault-tile__cta">
        <HudButton kind="secondary" size="sm" data-buy-pack="Expedition" onClick={onBuy}>
          {formatDollars(cents)}
        </HudButton>
      </div>
    </div>
  );
};

const ValuePacksStrip = ({
  questBonus,
  welcomeClaimed,
  boostSecondsLeft,
  webCheckout,
  bundles,
  onBuyWelcome,
  onBuyPack,
}: {
  questBonus: number | null;
  welcomeClaimed: boolean;
  boostSecondsLeft: number;
  webCheckout: boolean;
  bundles: readonly Exclude<ShopPackId, "Welcome">[];
  onBuyWelcome: () => void;
  onBuyPack: (packId: ShopPackId) => void;
}) => (
  <section data-shop-packs="" className="shop-sheet-section">
    <div className="shop-sheet-section__head">
      <span className="shop-vault-eyebrow">{SHOP_WORDS.packsHeading}</span>
      {webCheckout && <span className="text-hud-label text-hud-muted">{SHOP_WORDS.cashOnly}</span>}
    </div>
    <WelcomePackCard
      layout="compact"
      questBonus={questBonus}
      claimed={welcomeClaimed}
      boostSecondsLeft={boostSecondsLeft}
      webCheckout={webCheckout}
      onBuy={onBuyWelcome}
    />
    {webCheckout && <PackBundlesStrip bundles={bundles} onBuyPack={onBuyPack} />}
  </section>
);

const WelcomePackCard = ({
  layout,
  questBonus,
  claimed,
  boostSecondsLeft,
  webCheckout,
  onBuy,
}: {
  layout: "compact" | "banner";
  questBonus: number | null;
  claimed: boolean;
  boostSecondsLeft: number;
  webCheckout: boolean;
  onBuy: () => void;
}) => {
  const cents = SHOP_PACK_PRICE_CENTS.Welcome;
  const summary = welcomePackSummary(questBonus);
  const boostNotice = boostSecondsLeft > 0 && (
    <HudNotice tone="good" line={SHOP_WORDS.boostActive(formatDuration(boostSecondsLeft))} />
  );
  const action = claimed ? (
    layout === "banner" ? (
      <HudNotice tone="good" line={SHOP_WORDS.welcomeHeld} />
    ) : (
      <HudChip tone="good">{SHOP_WORDS.welcomeHeld}</HudChip>
    )
  ) : webCheckout ? (
    <HudButton
      kind="primary"
      size={layout === "compact" ? "sm" : undefined}
      icon={layout === "banner" ? shopPackMeaning("Welcome") : undefined}
      data-buy-pack="Welcome"
      onClick={onBuy}
    >
      {formatDollars(cents)}
    </HudButton>
  ) : null;

  if (layout === "banner") {
    return (
      <section data-shop-pack="Welcome" data-claimed={claimed ? "" : undefined} className="shop-sheet-welcome">
        <div className="shop-sheet-welcome__banner">
          <img src={WELCOME_PACK_HERO_URL} alt="" className="shop-sheet-welcome__art" />
        </div>
        <div className="shop-sheet-welcome__body">
          <div className="shop-sheet-welcome__head">
            <span className="shop-sheet-welcome__title">
              <Icon name={shopPackMeaning("Welcome")} size={28} />
              <span className="text-hud-body text-hud-ink">{SHOP_WORDS.packs.Welcome}</span>
            </span>
            <HudChip tone="gold">{SHOP_WORDS.welcomeOnceBadge}</HudChip>
          </div>
          <span className="text-hud-label text-hud-muted">{summary}</span>
          {boostNotice}
          {action}
        </div>
      </section>
    );
  }

  return (
    <div data-shop-pack="Welcome" data-claimed={claimed ? "" : undefined} className="shop-vault-welcome-strip">
      <img src={WELCOME_PACK_HERO_URL} alt="" className="shop-vault-welcome-strip__art" />
      <div className="shop-vault-welcome-strip__meta">
        <span className="shop-vault-welcome-strip__head">
          <span className="shop-vault-welcome-strip__name">{SHOP_WORDS.packs.Welcome}</span>
          <span className="shop-vault-pill shop-vault-pill--gold">{SHOP_WORDS.welcomeOnceBadge}</span>
        </span>
        <span className="shop-vault-welcome-strip__detail">{summary}</span>
        {boostNotice}
      </div>
      <div className="shop-vault-welcome-strip__cta">{action}</div>
    </div>
  );
};

const PackBundlesStrip = ({
  bundles,
  onBuyPack,
}: {
  bundles: readonly Exclude<ShopPackId, "Welcome">[];
  onBuyPack: (packId: ShopPackId) => void;
}) => (
  <div className="shop-vault-bundles" data-bundle-count={bundles.length}>
    {bundles.map((packId) => {
      const cents = SHOP_PACK_PRICE_CENTS[packId];
      const savings = packSavingsPercent(packId);
      return (
        <button
          key={packId}
          type="button"
          data-shop-pack={packId}
          data-buy-pack={packId}
          className="shop-vault-bundle"
          onClick={() => onBuyPack(packId)}
        >
          <span className="shop-vault-bundle__top">
            <Icon name={shopPackMeaning(packId)} size={18} />
            <span className="shop-vault-bundle__name">{SHOP_WORDS.packs[packId]}</span>
          </span>
          <span className="shop-vault-bundle__bottom">
            <span className="shop-vault-bundle__price">{formatDollars(cents)}</span>
            {savings !== null && <span className="shop-vault-bundle__save">{SHOP_WORDS.saveBadge(savings)}</span>}
          </span>
        </button>
      );
    })}
  </div>
);

const PacksListSection = ({ onDirectBuyPack }: { onDirectBuyPack: (packId: ShopPackId) => void }) => (
  <section data-shop-packs="" className="shop-sheet-section">
    <div className="shop-sheet-section__head">
      <span className="shop-vault-eyebrow">{SHOP_WORDS.packsHeading}</span>
      <HudChip>{SHOP_WORDS.cashOnly}</HudChip>
    </div>
    <div className="shop-sheet-list">
      {REPEATABLE_SHOP_PACKS.map((packId) => {
        const cents = SHOP_PACK_PRICE_CENTS[packId];
        const savings = packSavingsPercent(packId);
        return (
          <div key={packId} data-shop-pack={packId} className="shop-sheet-card">
            <Icon name={shopPackMeaning(packId)} size={36} />
            <div className="shop-sheet-card__meta">
              <span className="shop-sheet-card__title">
                <span className="text-hud-body text-hud-ink">{SHOP_WORDS.packs[packId]}</span>
                {savings !== null && <HudChip tone="good">{SHOP_WORDS.saveBadge(savings)}</HudChip>}
              </span>
              <span className="text-hud-label text-hud-muted">{shopPackDetail(packId)}</span>
            </div>
            <HudButton
              kind="secondary"
              size="sm"
              icon={shopPackMeaning(packId)}
              data-buy-pack={packId}
              onClick={() => onDirectBuyPack(packId)}
            >
              {formatDollars(cents)}
            </HudButton>
          </div>
        );
      })}
    </div>
  </section>
);

const BagStrip = ({ bag }: { bag: Record<ShopItemKind, number> }) => (
  <section data-shop-bag="" className="shop-sheet-bag" aria-label={SHOP_WORDS.myBag}>
    <span className="text-hud-label text-hud-muted">{SHOP_WORDS.myBag}</span>
    <div className="shop-sheet-bag__items">
      {SHOP_ITEM_KINDS.map((kind) => (
        <HudChip
          key={kind}
          icons={[shopItemMeaning(kind)]}
          label={`${SHOP_WORDS.items[kind].name} ${SHOP_WORDS.bagCount(bag[kind])}`}
        >
          {SHOP_WORDS.bagCount(bag[kind])}
        </HudChip>
      ))}
    </div>
  </section>
);

const FragmentsTopUpRow = ({
  fragments,
  webCheckout,
  onGetFragments,
}: {
  fragments: number;
  webCheckout: boolean;
  onGetFragments: () => void;
}) => (
  <HudRow
    lead={<Icon name="fragment" size={32} />}
    title={SHOP_WORDS.fragments(fragments)}
    detail={SHOP_WORDS.fragmentsLine(FRAGMENT_CENTS)}
    controls={
      webCheckout ? (
        <HudButton kind="secondary" icon="fragment" onClick={onGetFragments}>
          {FRAGMENTS_PAGE_WORDS.title}
        </HudButton>
      ) : undefined
    }
  />
);

export const ShopCodeField = () => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const { redeem, refusalLine, grantedLine } = useRedeemSealCode(owner);
  const [code, setCode] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    redeem.mutate(code);
  };
  return (
    <form data-shop="code" className="shop-vault-code" onSubmit={submit}>
      <span className="text-hud-label text-hud-muted">{SHOP_WORDS.haveCode}</span>
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <HudField
            aria-label={SEAL_CODE_WORDS.label}
            placeholder={SEAL_CODE_WORDS.placeholder}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            value={code}
            onChange={(typed) => {
              setCode(typed);
              redeem.reset();
            }}
          />
        </span>
        <HudButton
          kind="secondary"
          size="sm"
          type="submit"
          disabled={code.trim() === ""}
          busy={redeem.isPending ? SEAL_CODE_WORDS.redeeming : undefined}
        >
          {SEAL_CODE_WORDS.redeem}
        </HudButton>
      </span>
      {refusalLine && <HudNotice tone="warn" line={refusalLine} />}
      {grantedLine && <HudNotice tone="good" icon={shopPackMeaning("Welcome")} line={grantedLine} />}
      {redeem.isError && !refusalLine && (
        <HudNotice tone="bad" line={failureLine("season")} retry={() => redeem.mutate(code)} />
      )}
    </form>
  );
};

export const useReturnToShop = (openShop: () => void) => {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (hash !== SHOP_RETURN) return;
    openShop();
    navigate({ pathname, search }, { replace: true });
  }, [hash, navigate, openShop, pathname, search]);
};

const useOpenShopCheckout = () => {
  const location = useLocation();
  return (target?: DirectPurchaseTarget) => {
    if (!allowsWebCheckout()) return;
    const game = parsePlayRoute(location);
    if (!game) return;
    useInGameShopCheckoutStore
      .getState()
      .open(game, target ? { kind: "direct", target } : { kind: "fragments", fragments: DEFAULT_FRAGMENT_BUNDLE });
  };
};

function useShopReading(
  realm: NativeRows["Structure"],
): Omit<ShopViewProps, "code" | "onGetFragments" | "onDirectCheckout" | "onClose"> | null {
  const { setup, account } = useGame();
  const queryClient = useQueryClient();
  const identity = useIdentitySession();
  const identityOwner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const now = useCurrentBlockTimestamp();
  useNativeRevision(SHOP_MODELS);
  const fragments = useFragmentsHeld();
  const canBuySeal = useFragmentCommandEnabled("BuySeal");
  const canBuyGiftSeal = useFragmentCommandEnabled("BuyGiftSeal");
  const canBuyItem = useFragmentCommandEnabled("BuyItem");
  const sendingSeal = useInFlight("seal", PASS_KEY) !== undefined;
  const sendingGift = useInFlight("seal", GIFT_KEY) !== undefined;
  const buyingItem = useInFlight("shopItem", ITEM_ACTION_KEY) ?? null;
  const gameId = configManager.getActiveGameId();
  const owner = BigInt(account.account.address);
  const giftPurchaseCount = readGiftSealPurchaseCount(setup.store, gameId, owner);
  const giftsQuery = useGiftedSealCodes(identityOwner, { gameId, count: giftPurchaseCount });
  useEffect(() => {
    if (giftPurchaseCount > 0) void invalidateGiftedSealCodes(queryClient, identityOwner);
  }, [giftPurchaseCount, identityOwner, queryClient]);
  const seal = readSeasonPass(setup.store, gameId, owner);
  const quest = setup.store.get("QuestRules", { game_id: gameId });
  const bag = readAccountItems(setup.store, gameId, owner);
  const welcomeClaimed = readPackClaimed(setup.store, gameId, owner, "Welcome");
  const boostExpiresAt = readQuestBoostExpiresAt(setup.store, gameId, owner);
  const boostSecondsLeft = Math.max(0, boostExpiresAt - now);

  const buySeal = () =>
    sendOnce("seal", PASS_KEY, true, () =>
      setup.systemCalls.buy_seal({ signer: account.account as unknown as Account }),
    )
      .then(playOnApplied("shop.reward"))
      .catch((error: unknown) => toast.failed(error, SHOP_WORDS.passFailed));

  const buyGiftSeal = () =>
    sendOnce("seal", GIFT_KEY, true, () =>
      setup.systemCalls.buy_gift_seal({ signer: account.account as unknown as Account }),
    )
      .then(playOnApplied("shop.reward"))
      .then(() => {
        void invalidateGiftedSealCodes(queryClient, identityOwner);
      })
      .catch((error: unknown) => toast.failed(error, SHOP_WORDS.giftFailed));

  const buyItem = (kind: ShopItemKind) =>
    sendOnce("shopItem", ITEM_ACTION_KEY, kind, () =>
      setup.systemCalls.buy_item({
        signer: account.account as unknown as Account,
        itemKind: kind,
        quantity: 1,
      }),
    )
      .then(playOnApplied("shop.buy"))
      .catch((error: unknown) => toast.failed(error, SHOP_WORDS.itemFailed));

  if (fragments === null) return null;
  return {
    fragments,
    pass: seal.known
      ? seal.known.present
        ? { held: true }
        : { held: false, buying: sendingSeal, onBuy: canBuySeal ? buySeal : null }
      : null,
    questBonus: quest ? questBonusPercent(quest) : null,
    bonusHeld: freeBonusHolder(setup.store, realm, owner, now),
    bag,
    welcomeClaimed,
    boostSecondsLeft,
    buyingItem,
    gifting: sendingGift,
    gifts: giftsQuery.data?.gifts ?? [],
    onBuyItem: canBuyItem ? buyItem : null,
    onBuyGiftSeal: canBuyGiftSeal ? buyGiftSeal : null,
  };
}

function freeBonusHolder(
  store: ReturnType<typeof useGame>["setup"]["store"],
  realm: NativeRows["Structure"],
  owner: bigint,
  now: number,
): string | null {
  const source = readLaborBonus(store, realm.game_id, Number(realm.entity_id), owner, now).known?.source;
  return source === "realm" ? REALM : null;
}

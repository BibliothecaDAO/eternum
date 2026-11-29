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
import { notificationOwnerOf, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { invalidateGiftedSealCodes, useGiftedSealCodes, type GiftedSealCode } from "@/shell/play/gifted-seal-codes";
import { useRedeemSealCode } from "@/shell/play/seal-code";
import { GiftedSealCodesList, type GiftedSealCodesSurface } from "@/shell/shop/gifted-seal-codes-list";
import { shopItemMeaning, shopPackMeaning, WELCOME_PACK_HERO_URL } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudChip, HudField, HudNotice, HudRow, HudSheet } from "@/ui/design-system/kit/hud-elements";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { FRAGMENTS_PAGE_WORDS, REALM, SEAL_CODE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";
import { parsePlayRoute } from "@/play/navigation/play-route";
import { returnPathOf } from "@/shell/return-path";
import { fragmentsHref, type DirectPurchaseTarget } from "@/shell/shop/fragments-route";
import { SEASON_ONE_REALM_SKINS, SeasonOneSkins } from "@/shell/shop/season-one-skins";
import { toast } from "@/ui/features/event-feed/notify";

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

const SHOP_RETURN = "#shop";

export const ShopSheet = ({ realm, onClose }: { realm: NativeRows["Structure"]; onClose: () => void }) => {
  const sold = useFragmentsSold();
  const reading = useShopReading(realm);
  const openShopCheckout = useOpenShopCheckout();
  if (!sold) return <ShopClosedView code={<ShopCodeField />} onClose={onClose} />;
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

const ShopClosedView = ({ code, onClose }: { code: ReactNode; onClose: () => void }) => (
  <HudSheet label={SHOP_WORDS.title} onClose={onClose}>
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
  const webCheckout = allowsWebCheckout();
  const showBag = onBuyItem !== null || webCheckout || SHOP_ITEM_KINDS.some((kind) => bag[kind] > 0);
  const showPass =
    pass === null || pass.held || pass.onBuy !== null || webCheckout || onBuyGiftSeal !== null || gifts.length > 0;
  return (
    <HudSheet label={SHOP_WORDS.title} beside={<FragmentsHeld fragments={fragments} />} onClose={onClose}>
      {showBag && <BagStrip bag={bag} />}
      {(webCheckout || welcomeClaimed || boostSecondsLeft > 0) && (
        <WelcomePackCard
          questBonus={questBonus}
          claimed={welcomeClaimed}
          boostSecondsLeft={boostSecondsLeft}
          webCheckout={webCheckout}
          onBuy={() => onDirectCheckout({ kind: "pack", packId: "Welcome" })}
        />
      )}
      {showPass && (
        <PassSection
          pass={pass}
          fragments={fragments}
          questBonus={questBonus}
          bonusHeld={bonusHeld}
          gifting={gifting}
          gifts={gifts}
          webCheckout={webCheckout}
          onDirectBuy={() => onDirectCheckout({ kind: "seal" })}
          onBuyGiftSeal={onBuyGiftSeal}
        />
      )}
      {onBuyItem && <ItemsSection fragments={fragments} bag={bag} buyingItem={buyingItem} onBuyItem={onBuyItem} />}
      {webCheckout && <PacksSection onDirectBuyPack={(packId) => onDirectCheckout({ kind: "pack", packId })} />}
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
      {pass && !pass.held && code}
    </HudSheet>
  );
};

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

const WelcomePackCard = ({
  questBonus,
  claimed,
  boostSecondsLeft,
  webCheckout,
  onBuy,
}: {
  questBonus: number | null;
  claimed: boolean;
  boostSecondsLeft: number;
  webCheckout: boolean;
  onBuy: () => void;
}) => {
  const cents = SHOP_PACK_PRICE_CENTS.Welcome;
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
        <span className="text-hud-label text-hud-muted">{welcomePackSummary(questBonus)}</span>
        {boostSecondsLeft > 0 && (
          <HudNotice tone="good" line={SHOP_WORDS.boostActive(formatDuration(boostSecondsLeft))} />
        )}
        {claimed ? (
          <HudNotice tone="good" line={SHOP_WORDS.welcomeHeld} />
        ) : webCheckout ? (
          <HudButton kind="primary" icon={shopPackMeaning("Welcome")} data-buy-pack="Welcome" onClick={onBuy}>
            {FRAGMENTS_PAGE_WORDS.pay(cents)} · {SHOP_WORDS.packs.Welcome}
          </HudButton>
        ) : null}
      </div>
    </section>
  );
};

const PassSection = ({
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
  const giftButton = pass !== null && onBuyGiftSeal !== null && (
    <HudButton
      kind="secondary"
      icon="final-seal"
      data-buy-gift-seal=""
      disabled={fragments < PASS_PRICE}
      busy={gifting ? SHOP_WORDS.gifting : undefined}
      onClick={onBuyGiftSeal}
    >
      {SHOP_WORDS.giftPass} · {formatCharge(PASS_PRICE)}
    </HudButton>
  );

  if (pass?.held) {
    return (
      <section data-shop="pass" data-held="" className="shop-sheet-seal">
        <div className="flex items-center justify-between gap-2">
          <HudNotice tone="good" line={SHOP_WORDS.held} />
          <HudChip tone="gold">{SHOP_WORDS.founderBadge}</HudChip>
        </div>
        <div className="shop-sheet-perks">
          {questBonus !== null && (
            <span className="text-hud-label text-hud-good">{SHOP_WORDS.questBonus(questBonus)}</span>
          )}
          <span className="text-hud-label text-hud-good">{SHOP_WORDS.sealDailyDrip(SEAL_DAILY_DRIP)}</span>
          <span className="text-hud-label text-hud-ink">{SHOP_WORDS.sealPaysNext(SEAL_EARN_BACK_DAYS)}</span>
          <span className="text-hud-label text-hud-muted">
            {SHOP_WORDS.skinsIncluded(SEASON_ONE_REALM_SKINS.length)}
          </span>
        </div>
        <SeasonOneSkins surface="hud" />
        {giftButton}
        {gifts.length > 0 && <GiftedSealCodesList gifts={gifts} surface={HUD_GIFT_SURFACE} />}
      </section>
    );
  }
  return (
    <section data-shop="pass" className="shop-sheet-seal">
      <HudRow
        lead={<Icon name="final-seal" size={44} />}
        title={SHOP_WORDS.pass}
        detail={SHOP_WORDS.passFor}
        trail={<HudChip tone="gold">{SHOP_WORDS.founderBadge}</HudChip>}
      />
      <div className="shop-sheet-perks">
        {questBonus !== null && (
          <span className="text-hud-body text-hud-good">{SHOP_WORDS.questBonus(questBonus)}</span>
        )}
        <span className="text-hud-label text-hud-good">{SHOP_WORDS.sealDailyDrip(SEAL_DAILY_DRIP)}</span>
        <span className="text-hud-label text-hud-ink">{SHOP_WORDS.sealPaysNext(SEAL_EARN_BACK_DAYS)}</span>
        <span className="text-hud-label text-hud-muted">{SHOP_WORDS.skinsIncluded(SEASON_ONE_REALM_SKINS.length)}</span>
        {webCheckout && <span className="text-hud-label text-hud-muted">{SHOP_WORDS.directCheckoutNote}</span>}
      </div>
      <SeasonOneSkins surface="hud" />
      {bonusHeld !== null && <HudNotice tone="good" line={SHOP_WORDS.bonusHeld(bonusHeld)} />}
      {pass && (
        <PassFoot
          pass={pass}
          fragments={fragments}
          webCheckout={webCheckout}
          onDirectBuy={onDirectBuy}
          giftButton={giftButton}
        />
      )}
      {gifts.length > 0 && <GiftedSealCodesList gifts={gifts} surface={HUD_GIFT_SURFACE} />}
    </section>
  );
};

const PassFoot = ({
  pass,
  fragments,
  webCheckout,
  onDirectBuy,
  giftButton,
}: {
  pass: Extract<PassState, { held: false }>;
  fragments: number;
  webCheckout: boolean;
  onDirectBuy: () => void;
  giftButton: ReactNode;
}) => {
  if (!pass.onBuy && !webCheckout && !giftButton) return null;
  const more = Math.max(0, PASS_PRICE - fragments);
  const bundle = more > 0 ? bundleForFragments(more) : null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="shop-sheet-pass-actions">
        {pass.onBuy && (
          <HudButton
            kind="primary"
            icon="fragment"
            data-buy-seal-fragments=""
            disabled={more > 0}
            busy={pass.buying ? SHOP_WORDS.getting : undefined}
            onClick={pass.onBuy}
          >
            {formatCharge(PASS_PRICE)} · {SHOP_WORDS.getPass}
          </HudButton>
        )}
        {webCheckout && (
          <HudButton kind="primary" icon="final-seal" data-buy-seal-direct="" onClick={onDirectBuy}>
            {FRAGMENTS_PAGE_WORDS.pay(SEAL_PRICE_CENTS)} · {SHOP_WORDS.getPass}
          </HudButton>
        )}
        {giftButton}
      </div>
      {pass.onBuy && bundle && (
        <span data-shop-short className="text-hud-label text-hud-muted">
          {SHOP_WORDS.short(fragments, bundle.fragments, bundle.cents)}
        </span>
      )}
    </div>
  );
};

const ItemsSection = ({
  fragments,
  bag,
  buyingItem,
  onBuyItem,
}: {
  fragments: number;
  bag: Record<ShopItemKind, number>;
  buyingItem: ShopItemKind | null;
  onBuyItem: (kind: ShopItemKind) => void;
}) => (
  <section data-shop-items="" className="shop-sheet-section">
    <div className="shop-sheet-section__head">
      <span className="text-hud-label text-hud-muted">{SHOP_WORDS.itemsHeading}</span>
      <HudChip>{SHOP_WORDS.fragmentsOnly}</HudChip>
    </div>
    <div className="shop-sheet-list">
      {SHOP_ITEM_KINDS.map((kind) => {
        const price = SHOP_ITEM_PRICE[kind];
        return (
          <div key={kind} data-shop-item={kind} className="shop-sheet-card">
            <Icon name={shopItemMeaning(kind)} size={36} />
            <div className="shop-sheet-card__meta">
              <span className="shop-sheet-card__title">
                <span className="text-hud-body text-hud-ink">{SHOP_WORDS.items[kind].name}</span>
                <HudChip>{SHOP_WORDS.ownedCount(bag[kind])}</HudChip>
              </span>
              <span className="text-hud-label text-hud-muted">{SHOP_WORDS.items[kind].detail}</span>
            </div>
            <HudButton
              kind="secondary"
              size="sm"
              icon="fragment"
              data-buy-item={kind}
              disabled={fragments < price || buyingItem !== null}
              busy={buyingItem === kind ? SHOP_WORDS.buying : undefined}
              onClick={() => onBuyItem(kind)}
            >
              {formatCharge(price)}
            </HudButton>
          </div>
        );
      })}
    </div>
  </section>
);

const PacksSection = ({ onDirectBuyPack }: { onDirectBuyPack: (packId: ShopPackId) => void }) => (
  <section data-shop-packs="" className="shop-sheet-section">
    <div className="shop-sheet-section__head">
      <span className="text-hud-label text-hud-muted">{SHOP_WORDS.packsHeading}</span>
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

const FragmentsHeld = ({ fragments }: { fragments: number }) => (
  <HudChip icons={["fragment"]} label={SHOP_WORDS.fragments(fragments)}>
    {formatShort(fragments)}
  </HudChip>
);

export const ShopCodeField = () => {
  const owner = useIdentitySessionStore((state) => notificationOwnerOf(state.session));
  const { redeem, refusal } = useRedeemSealCode(owner);
  const [code, setCode] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    redeem.mutate(code);
  };
  return (
    <form data-shop="code" className="flex flex-col gap-1" onSubmit={submit}>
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
          type="submit"
          disabled={code.trim() === ""}
          busy={redeem.isPending ? SEAL_CODE_WORDS.redeeming : undefined}
        >
          {SEAL_CODE_WORDS.redeem}
        </HudButton>
      </span>
      {refusal && <HudNotice tone="warn" line={SEAL_CODE_WORDS.refused[refusal]} />}
      {redeem.isError && !refusal && (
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
  const navigate = useNavigate();
  return (target?: DirectPurchaseTarget) => {
    const game = parsePlayRoute(location);
    if (game) navigate(fragmentsHref(game, `${returnPathOf(location)}${SHOP_RETURN}`, target));
  };
};

function useShopReading(
  realm: NativeRows["Structure"],
): Omit<ShopViewProps, "code" | "onGetFragments" | "onDirectCheckout" | "onClose"> | null {
  const { setup, account } = useGame();
  const queryClient = useQueryClient();
  const identityOwner = useIdentitySessionStore((state) => notificationOwnerOf(state.session));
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
    ).catch((error: unknown) => toast.failed(error, SHOP_WORDS.passFailed));

  const buyGiftSeal = () =>
    sendOnce("seal", GIFT_KEY, true, () =>
      setup.systemCalls.buy_gift_seal({ signer: account.account as unknown as Account }),
    )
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
    ).catch((error: unknown) => toast.failed(error, SHOP_WORDS.itemFailed));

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

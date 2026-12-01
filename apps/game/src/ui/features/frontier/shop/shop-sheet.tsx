import "./shop-sheet.css";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import type { Account } from "starknet";
import type { RedeemCodeKind } from "@realms-world/identity";
import { configManager, readQuestBonus, readSeasonPass } from "@bibliothecadao/eternum";
import {
  nativeFragmentConstants,
  questBonusFrom,
  questBonusPercent,
  questBonusPercents,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_PRICE_CENTS,
  type NativeRows,
  type QuestBonusPercents,
  type QuestBonusSource,
  type ShopItemKind,
  type ShopPackId,
} from "@bibliothecadao/eternum/game-client";
import { bundleForFragments, formatCharge, formatDollars, formatShort, STORE_PRODUCTS } from "@bibliothecadao/types";
import { useGame } from "@/hooks/context/game-context";
import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { invalidateGiftedSealCodes, useGiftedSealCodes, type GiftedSealCode } from "@/shell/play/gifted-seal-codes";
import { useRedeemSealCode } from "@/shell/play/seal-code";
import { GiftedSealCodesList, type GiftedSealCodesSurface } from "@/shell/shop/gifted-seal-codes-list";
import { SEAL_ART_URL, shopItemMeaning, shopPackArt, shopPackMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudChip, HudField, HudNotice, HudRow, HudSheet } from "@/ui/design-system/kit/hud-elements";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { FRAGMENTS_PAGE_WORDS, QUEST_BONUS_HOLDERS, SEAL_CODE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";
import { parsePlayRoute } from "@/play/navigation/play-route";
import type { DirectPurchaseTarget } from "@/shell/shop/fragments-route";
import {
  DEFAULT_FRAGMENT_BUNDLE,
  SHOP_RETURN,
  useInGameShopCheckoutStore,
  type CheckoutSelection,
} from "@/shell/shop/in-game-checkout-store";
import { toast } from "@/ui/features/event-feed/notify";
import { playOnApplied } from "@/audio/sound-cues";

import { useFragmentCommandEnabled, useFragmentsHeld, useFragmentsSold } from "../value/fragments";
import {
  packRetailCents,
  packSavingsPercent,
  readAccountItems,
  readGiftSealPurchaseCount,
  readPackClaimed,
  REPEATABLE_SHOP_PACKS,
  purchaseItems,
} from "../value/shop-items";
import { RedeemedReveal } from "./reward-reveal";
import { FragmentTile, OfferCard, OfferSection, OfferShelf, PackTile, ShopOffers } from "./shop-offers";

const FRAGMENT_PRODUCTS = Object.entries(STORE_PRODUCTS) as [
  keyof typeof STORE_PRODUCTS,
  (typeof STORE_PRODUCTS)[keyof typeof STORE_PRODUCTS],
][];

const SHOP_MODELS = [
  "Seal",
  "QuestRules",
  "SliceRules",
  "SettledRealm",
  "AccountItem",
  "PackClaimed",
  "GiftSealPurchase",
] as const;
const PASS_PRICE = nativeFragmentConstants.SEAL_FRAGMENTS;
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
  bonusNote: string | null;
  bag: Record<ShopItemKind, number>;
  welcomeClaimed: boolean;
  buyingItem: ShopItemKind | null;
  gifting: boolean;
  gifts: readonly GiftedSealCode[];
  onBuyItem: ((kind: ShopItemKind) => void) | null;
  onDirectCheckout: (target: DirectPurchaseTarget) => void;
  onBuyGiftSeal: (() => void) | null;
  code: ReactNode;
  onGetFragments: (fragments: number | null) => void;
  onClose: () => void;
}

export const ShopSheet = ({ realm, onClose }: { realm: NativeRows["Structure"]; onClose: () => void }) => {
  const sold = useFragmentsSold();
  const reading = useShopReading(realm);
  const openShopCheckout = useOpenShopCheckout(reading?.questBonus ?? null);
  const [granted, setGranted] = useState<RedeemCodeKind | null>(null);
  const code = <ShopCodeField onGranted={setGranted} />;
  const reveal = granted && <RedeemedReveal granted={granted} onCollect={() => setGranted(null)} />;
  if (!sold) {
    return (
      <>
        <ShopClosedView fragments={reading?.fragments ?? null} code={code} onClose={onClose} />
        {reveal}
      </>
    );
  }
  return (
    reading && (
      <>
        <ShopView
          {...reading}
          code={code}
          onGetFragments={(fragments) =>
            openShopCheckout({ kind: "fragments", fragments: fragments ?? DEFAULT_FRAGMENT_BUNDLE })
          }
          onDirectCheckout={(target) => openShopCheckout({ kind: "direct", target })}
          onClose={onClose}
        />
        {reveal}
      </>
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
  bonusNote,
  bag,
  welcomeClaimed,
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
  const showWelcome = webCheckout || welcomeClaimed;
  const showPass =
    pass === null || pass.held || pass.onBuy !== null || webCheckout || onBuyGiftSeal !== null || gifts.length > 0;
  const buyPack = (packId: ShopPackId) => onDirectCheckout({ kind: "pack", packId });

  return (
    <HudSheet
      label={SHOP_WORDS.title}
      beside={
        <ShopHeaderActions
          fragments={fragments}
          webCheckout={webCheckout}
          onGetFragments={() => onGetFragments(null)}
        />
      }
      onClose={onClose}
      openSound="shop.open"
    >
      <div className="shop-vault" data-shop-vault="">
        <ShopOffers surface="hud">
          {showWelcome && (
            <OfferCard
              offer="Welcome"
              title={SHOP_WORDS.packs.Welcome}
              art={shopPackArt("Welcome")}
              perks={purchaseItems({ kind: "pack", packId: "Welcome" }, questBonus)}
              owned={welcomeClaimed}
              savings={packSavingsPercent("Welcome")}
              wasCents={packRetailCents("Welcome")}
              note={!welcomeClaimed && bonusNote !== null && <HudNotice tone="good" line={bonusNote} />}
              actions={
                webCheckout &&
                (welcomeClaimed ? (
                  <HudButton
                    kind="secondary"
                    size="sm"
                    icon={shopPackMeaning("Welcome")}
                    data-gift-pack="Welcome"
                    onClick={() => onDirectCheckout({ kind: "pack", packId: "Welcome", gift: true })}
                  >
                    {SHOP_WORDS.giftAction(SHOP_PACK_PRICE_CENTS.Welcome)}
                  </HudButton>
                ) : (
                  <HudButton kind="primary" size="sm" data-buy-pack="Welcome" onClick={() => buyPack("Welcome")}>
                    {formatDollars(SHOP_PACK_PRICE_CENTS.Welcome)}
                  </HudButton>
                ))
              }
            />
          )}
          {showPass && (
            <SealOffer
              pass={pass}
              fragments={fragments}
              questBonus={questBonus}
              bonusNote={bonusNote}
              gifting={gifting}
              webCheckout={webCheckout}
              onDirectBuy={() => onDirectCheckout({ kind: "seal" })}
              onDirectGift={() => onDirectCheckout({ kind: "seal", gift: true })}
              onBuyGiftSeal={onBuyGiftSeal}
            />
          )}
          {(onBuyItem || SHOP_ITEM_KINDS.some((kind) => bag[kind] > 0)) && (
            <SuppliesGrid fragments={fragments} bag={bag} buyingItem={buyingItem} onBuyItem={onBuyItem} />
          )}
          {webCheckout && (
            <OfferSection title={SHOP_WORDS.packsHeading}>
              <OfferShelf data-shop-packs="">
                {REPEATABLE_SHOP_PACKS.map((packId) => (
                  <PackTile
                    key={packId}
                    packId={packId}
                    actions={
                      <HudButton kind="primary" size="sm" data-buy-pack={packId} onClick={() => buyPack(packId)}>
                        {formatDollars(SHOP_PACK_PRICE_CENTS[packId])}
                      </HudButton>
                    }
                  />
                ))}
              </OfferShelf>
            </OfferSection>
          )}
          {webCheckout && (
            <OfferSection title={SHOP_WORDS.fragmentsHeading}>
              <OfferShelf data-fragment-packs="">
                {FRAGMENT_PRODUCTS.map(([product, pack]) => (
                  <FragmentTile
                    key={product}
                    product={product}
                    fragments={pack.fragments}
                    actions={
                      <HudButton
                        kind="primary"
                        size="sm"
                        data-buy-fragments={pack.fragments}
                        onClick={() => onGetFragments(pack.fragments)}
                      >
                        {formatDollars(pack.cents)}
                      </HudButton>
                    }
                  />
                ))}
              </OfferShelf>
            </OfferSection>
          )}
        </ShopOffers>
        {gifts.length > 0 && <GiftedSealCodesList gifts={gifts} surface={HUD_GIFT_SURFACE} />}
        {pass !== null && !pass.held && code}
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

const SealOffer = ({
  pass,
  fragments,
  questBonus,
  bonusNote,
  gifting,
  webCheckout,
  onDirectBuy,
  onDirectGift,
  onBuyGiftSeal,
}: {
  pass: PassState | null;
  fragments: number;
  questBonus: number | null;
  bonusNote: string | null;
  gifting: boolean;
  webCheckout: boolean;
  onDirectBuy: () => void;
  onDirectGift: () => void;
  onBuyGiftSeal: (() => void) | null;
}) => {
  const held = pass?.held === true;
  return (
    <OfferCard
      offer="seal"
      title={SHOP_WORDS.pass}
      art={SEAL_ART_URL}
      perks={purchaseItems({ kind: "seal" }, questBonus)}
      owned={held}
      savings={null}
      wasCents={null}
      actions={
        held ? (
          <>
            {webCheckout && (
              <HudButton kind="secondary" size="sm" icon="final-seal" data-gift-seal-direct="" onClick={onDirectGift}>
                {SHOP_WORDS.giftAction(SEAL_PRICE_CENTS)}
              </HudButton>
            )}
            {onBuyGiftSeal && (
              <HudButton
                kind="secondary"
                size="sm"
                icon="fragment"
                data-buy-gift-seal=""
                disabled={fragments < PASS_PRICE}
                busy={gifting ? SHOP_WORDS.gifting : undefined}
                onClick={onBuyGiftSeal}
              >
                {SHOP_WORDS.giftPass} · {formatCharge(PASS_PRICE)}
              </HudButton>
            )}
          </>
        ) : (
          pass && (
            <SealBuyButtons
              pass={pass}
              fragments={fragments}
              gifting={gifting}
              webCheckout={webCheckout}
              onDirectBuy={onDirectBuy}
              onBuyGiftSeal={onBuyGiftSeal}
            />
          )
        )
      }
      note={<SealNote pass={pass} fragments={fragments} bonusNote={bonusNote} />}
    />
  );
};

const SealBuyButtons = ({
  pass,
  fragments,
  gifting,
  webCheckout,
  onDirectBuy,
  onBuyGiftSeal,
}: {
  pass: Extract<PassState, { held: false }>;
  fragments: number;
  gifting: boolean;
  webCheckout: boolean;
  onDirectBuy: () => void;
  onBuyGiftSeal: (() => void) | null;
}) => (
  <>
    {pass.onBuy && (
      <HudButton
        kind="primary"
        size="sm"
        icon="fragment"
        data-buy-seal-fragments=""
        aria-label={`${formatCharge(PASS_PRICE)} · ${SHOP_WORDS.getSealShort}`}
        disabled={fragments < PASS_PRICE}
        busy={pass.buying ? SHOP_WORDS.getting : undefined}
        onClick={pass.onBuy}
      >
        {formatCharge(PASS_PRICE)}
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
        icon="fragment"
        data-buy-gift-seal=""
        aria-label={`${SHOP_WORDS.giftPass} · ${formatCharge(PASS_PRICE)}`}
        disabled={fragments < PASS_PRICE}
        busy={gifting ? SHOP_WORDS.gifting : undefined}
        onClick={onBuyGiftSeal}
      >
        {SHOP_WORDS.giftShort} · {formatCharge(PASS_PRICE)}
      </HudButton>
    )}
  </>
);

const SealNote = ({
  pass,
  fragments,
  bonusNote,
}: {
  pass: PassState | null;
  fragments: number;
  bonusNote: string | null;
}) => {
  if (!pass || pass.held) return null;
  const more = Math.max(0, PASS_PRICE - fragments);
  const bundle = pass.onBuy && more > 0 ? bundleForFragments(more) : null;
  return (
    <>
      {bonusNote !== null && <HudNotice tone="good" line={bonusNote} />}
      {bundle && (
        <span data-shop-short className="text-hud-label text-hud-muted">
          {SHOP_WORDS.short(fragments, bundle.fragments, bundle.cents)}
        </span>
      )}
    </>
  );
};

const SuppliesGrid = ({
  fragments,
  bag,
  buyingItem,
  onBuyItem,
}: {
  fragments: number;
  bag: Record<ShopItemKind, number>;
  buyingItem: ShopItemKind | null;
  onBuyItem: ((kind: ShopItemKind) => void) | null;
}) => (
  <OfferSection title={SHOP_WORDS.suppliesHeading} cue={SHOP_WORDS.fragmentsOnly}>
    <div className="shop-vault-grid" data-shop-items="">
      {SHOP_ITEM_KINDS.map((kind) => (
        <SupplyTile
          key={kind}
          kind={kind}
          held={bag[kind]}
          fragments={fragments}
          buying={buyingItem === kind}
          busyAny={buyingItem !== null}
          onBuy={onBuyItem && (() => onBuyItem(kind))}
        />
      ))}
    </div>
  </OfferSection>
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
  onBuy: (() => void) | null;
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
      {onBuy && (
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
      )}
    </div>
  );
};

export const ShopCodeField = ({ onGranted }: { onGranted?: (kind: RedeemCodeKind) => void }) => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const { redeem, refusalLine, grantedLine } = useRedeemSealCode(owner, onGranted);
  const [code, setCode] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    redeem.mutate(code);
  };
  return (
    <form data-shop="code" className="shop-vault-code" onSubmit={submit}>
      <span className="text-hud-label text-hud-muted">{SEAL_CODE_WORDS.haveCode}</span>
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

const useOpenShopCheckout = (questBonusPercent: number | null) => {
  const location = useLocation();
  return (selection: CheckoutSelection) => {
    if (!allowsWebCheckout()) return;
    const game = parsePlayRoute(location);
    if (!game) return;
    useInGameShopCheckoutStore.getState().open(game, selection, questBonusPercent);
  };
};

const bonusNoteOf = (
  percents: QuestBonusPercents | null,
  source: QuestBonusSource | null | undefined,
): string | null => {
  if (percents === null || !source || source === "boost") return null;
  const held = questBonusFrom(percents, source);
  const holder = QUEST_BONUS_HOLDERS[source];
  return held < percents.full ? SHOP_WORDS.bonusRaised(holder, held, percents.full) : SHOP_WORDS.bonusHeld(holder);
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
  const percents = quest ? questBonusPercents(questBonusPercent(quest)) : null;
  const bonusSource = readQuestBonus(setup.store, realm, owner, now).known?.source;
  return {
    fragments,
    pass: seal.known
      ? seal.known.present
        ? { held: true }
        : { held: false, buying: sendingSeal, onBuy: canBuySeal ? buySeal : null }
      : null,
    questBonus: percents?.full ?? null,
    bonusNote: bonusNoteOf(percents, bonusSource),
    bag,
    welcomeClaimed,
    buyingItem,
    gifting: sendingGift,
    gifts: giftsQuery.data?.gifts ?? [],
    onBuyItem: canBuyItem ? buyItem : null,
    onBuyGiftSeal: canBuyGiftSeal ? buyGiftSeal : null,
  };
}

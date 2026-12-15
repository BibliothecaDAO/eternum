import "./shop-sheet.css";

import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import type { Account } from "starknet";
import type { RedeemCodeKind } from "@realms-world/identity";
import { configManager, readQuestBonus, readSeasonPass } from "@bibliothecadao/eternum";
import {
  BEST_VALUE_PACK,
  packRetailCents,
  packSavingsPercent,
  questBonusFrom,
  questBonusPercent,
  questBonusPercents,
  shopPacksOffered,
  SHOP_ITEM_PRICE,
  SHOP_PACK_PRICE_CENTS,
  type NativeRows,
  type QuestBonusPercents,
  type QuestBonusSource,
  type ShopItemKind,
  ownHeldGlory,
  type ShopPackId,
} from "@bibliothecadao/eternum/game-client";
import { STORE_PRODUCTS } from "@bibliothecadao/types";
import { useGame } from "@/hooks/context/game-context";
import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { payOnce, type SealCall, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { paySealOnce, type SealPayment, useSealPayment } from "@/hooks/store/use-seal-payment";
import { untilSettled } from "@/sync/action-outcome";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { invalidateGiftedSealCodes, useGiftedSealCodes, type GiftedSealCode } from "@/shell/play/gifted-seal-codes";
import { useRedeemSealCode } from "@/shell/play/seal-code";
import { GiftedSealCodesList, type GiftedSealCodesSurface } from "@/shell/shop/gifted-seal-codes-list";
import { SEAL_ART_URL, shopItemMeaning, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import {
  HudButton,
  HudChip,
  HudConfirm,
  HudField,
  HudModalLayer,
  HudNotice,
  HudPage,
  HudRow,
  HudSheet,
  HudTabs,
} from "@/ui/design-system/kit/hud-elements";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import { parsePlayRoute } from "@/play/navigation/play-route";
import type { DirectPurchaseTarget } from "@/shell/shop/fragments-route";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import { SHOP_RETURN, useInGameShopCheckoutStore } from "@/shell/shop/in-game-checkout-store";
import { paymentInFlightOf } from "@/shell/shop/payment-in-flight";
import { useRealmsPlayer } from "@/shell/herald";
import { toast } from "@/ui/features/event-feed/notify";
import { playOnApplied } from "@/audio/sound-cues";

import { useFragmentCommandEnabled, useFragmentsHeld, useFragmentsSold } from "../value/fragments";
import {
  readAccountItems,
  readGiftSealPurchaseCount,
  readPackClaimed,
  purchaseItems,
  shopItemKindsIn,
  currentSeasonIn,
} from "../value/shop-items";
import { RedeemedReveal } from "./reward-reveal";
import {
  firstSealFor,
  ItemConfirm,
  NO_SEAL_SALES,
  SEAL_CALL_WORDS,
  SealConfirm,
  sealPrices,
  sealSales,
  type GloryTopUp,
  type SealFor,
  type ShopConfirmSurface,
} from "./shop-confirm";
import { useAspectBoard } from "../aspect/aspect-page";
import {
  FragmentTile,
  OfferCard,
  OfferNote,
  OfferPair,
  OfferSection,
  OfferShelf,
  OfferShelves,
  offerTarget,
  OfferTile,
  PackTile,
  SHOP_TABS,
  ShopOffers,
  type ShopTab,
} from "./shop-offers";

const FRAGMENT_PRODUCTS = Object.entries(STORE_PRODUCTS) as [
  keyof typeof STORE_PRODUCTS,
  (typeof STORE_PRODUCTS)[keyof typeof STORE_PRODUCTS],
][];

const SHOP_MODELS = [
  "GameRelease",
  "Seal",
  "QuestRules",
  "SliceRules",
  "SettledRealm",
  "AccountItem",
  "CurrentSeason",
  "PackClaimed",
  "GiftSealPurchase",
] as const;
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

export type PassState = { held: true } | { held: false; onBuy: (() => unknown) | null };

export interface ShopViewProps {
  place: ShopPlace;
  fragments: number;
  glory: GloryTopUp | null;
  pass: PassState | null;
  questBonus: number | null;
  bonusNote: string | null;
  bag: Record<ShopItemKind, number>;
  items: readonly ShopItemKind[];
  packs: readonly ShopPackId[];
  welcomeClaimed: boolean;
  buyingItem: ShopItemKind | null;
  boughtItem: ShopItemKind | null;
  sealPayment: SealPayment;
  gifts: readonly GiftedSealCode[];
  onBuyItem: ((kind: ShopItemKind) => unknown) | null;
  onDirectCheckout: (target: DirectPurchaseTarget) => void;
  onBuyGiftSeal: (() => unknown) | null;
  code: ReactNode;
  onGetFragments: (fragments: number) => void;
  onClose: () => void;
}

export type ShopPlace = "page" | "rail";

const ShopFrame = ({ place, onClose, children }: { place: ShopPlace; onClose: () => void; children: ReactNode }) =>
  place === "rail" ? (
    <HudSheet label={words.shop.title} onClose={onClose} openSound="shop.open">
      {children}
    </HudSheet>
  ) : (
    <HudPage label={words.shop.title} icon="shop" fills onClose={onClose} openSound="shop.open">
      {children}
    </HudPage>
  );

export const ShopSheet = ({
  realm,
  place,
  onClose,
}: {
  realm: NativeRows["Structure"];
  place: ShopPlace;
  onClose: () => void;
}) => {
  const sold = useFragmentsSold();
  const reading = useShopReading(realm);
  const openShopCheckout = useOpenShopCheckout(reading?.questBonus ?? null);
  useResumePaymentInFlight(openShopCheckout);
  const [granted, setGranted] = useState<RedeemCodeKind | null>(null);
  const code = <ShopCodeField onGranted={setGranted} />;
  const questBonus = useQuestBonusPercents()?.full ?? null;
  const reveal = granted && (
    <RedeemedReveal granted={granted} questBonusPercent={questBonus} onCollect={() => setGranted(null)} />
  );
  if (!sold) {
    return (
      <>
        <ShopClosedView place={place} code={code} onClose={onClose} />
        {reveal}
      </>
    );
  }
  return (
    reading && (
      <>
        <ShopView
          {...reading}
          place={place}
          code={code}
          onGetFragments={openShopCheckout}
          onDirectCheckout={openShopCheckout}
          onClose={onClose}
        />
        {reveal}
      </>
    )
  );
};

const ShopClosedView = ({ place, code, onClose }: { place: ShopPlace; code: ReactNode; onClose: () => void }) => (
  <ShopFrame place={place} onClose={onClose}>
    <section data-shop="closed" className="flex flex-col gap-2">
      <HudRow
        lead={<Icon name="fragment" size={32} />}
        title={words.fragmentsPage.closedTitle}
        detail={words.fragmentsPage.closedLine}
      />
      {code}
    </section>
  </ShopFrame>
);

export const ShopView = ({
  place,
  fragments,
  glory,
  pass,
  questBonus,
  bonusNote,
  bag,
  items,
  packs,
  welcomeClaimed,
  buyingItem,
  boughtItem,
  sealPayment,
  gifts,
  onBuyItem,
  onDirectCheckout,
  onBuyGiftSeal,
  code,
  onGetFragments,
  onClose,
}: ShopViewProps) => {
  const webCheckout = allowsWebCheckout();
  const [tab, setTab] = useState<ShopTab>("featured");
  const [asking, setAsking] = useState<Asking | null>(null);
  const busy = sealPayment.sending && SEAL_CALL_WORDS[sealPayment.sending].busy;
  const sealHeld = pass?.held === true;
  const seal = pass
    ? sealSales({
        held: sealHeld,
        me: { spend: sealHeld ? null : pass.onBuy, busy },
        gift: { spend: onBuyGiftSeal, busy },
        dollars: webCheckout,
      })
    : NO_SEAL_SALES;
  const sealSale = seal.me ?? seal.gift;
  const showWelcome = webCheckout || welcomeClaimed;
  const showPass =
    pass === null || sealHeld || pass.onBuy !== null || webCheckout || onBuyGiftSeal !== null || gifts.length > 0;
  const welcome: DirectPurchaseTarget = welcomeClaimed
    ? { kind: "pack", packId: "Welcome", gift: true }
    : { kind: "pack", packId: "Welcome" };
  const payer = {
    surface: HUD_CONFIRM_SURFACE,
    fragments,
    glory,
    webCheckout,
    onDone: () => setAsking((current) => (current === asking ? null : current)),
  };
  const welcomeCard = showWelcome && (
    <PackCard
      key="Welcome"
      packId="Welcome"
      questBonus={questBonus}
      owned={welcomeClaimed}
      note={!welcomeClaimed && bonusNote !== null && <OfferNote tone="good" line={bonusNote} />}
      onBuy={webCheckout ? () => onDirectCheckout(welcome) : null}
      target={welcome}
    />
  );
  const bestValueCard = webCheckout && (
    <PackCard
      key={BEST_VALUE_PACK}
      packId={BEST_VALUE_PACK}
      questBonus={questBonus}
      owned={false}
      note={null}
      onBuy={() => onDirectCheckout({ kind: "pack", packId: BEST_VALUE_PACK })}
      target={{ kind: "pack", packId: BEST_VALUE_PACK }}
    />
  );
  const sealCard = showPass && (
    <OfferCard
      key="seal"
      offer="seal"
      title={words.shop.pass}
      art={SEAL_ART_URL}
      perks={purchaseItems({ kind: "seal" }, questBonus)}
      owned={sealHeld}
      savings={null}
      wasCents={null}
      prices={sealSale ? sealPrices(sealSale) : []}
      buy={
        sealSale && {
          target: offerTarget.direct(sealSale.target),
          onBuy: () => setAsking({ kind: "seal", sealFor: firstSealFor(seal) }),
        }
      }
      note={<SealNote refused={sealPayment.refused} bonusNote={sealHeld ? null : bonusNote} />}
    />
  );
  const forMe = [!welcomeClaimed && welcomeCard, !sealHeld && sealCard, bestValueCard].filter(Boolean);
  const asGifts = [welcomeClaimed && welcomeCard, sealHeld && sealCard].filter(Boolean);
  const supplies = onBuyItem !== null || items.some((kind) => bag[kind] > 0);
  const panels: Record<ShopTab, ReactNode> = {
    featured: forMe.length > 0 && <OfferPair>{forMe}</OfferPair>,
    packs: (supplies || webCheckout) && (
      <>
        {supplies && (
          <SuppliesShelf
            bag={bag}
            items={items}
            buyingItem={buyingItem}
            boughtItem={boughtItem}
            onAsk={onBuyItem && ((item) => setAsking({ kind: "item", item }))}
          />
        )}
        {webCheckout && (
          <BoughtWithDollars packs={packs} onDirectCheckout={onDirectCheckout} onGetFragments={onGetFragments} />
        )}
      </>
    ),
    gifts: (
      <>
        {asGifts.length > 0 && <OfferPair>{asGifts}</OfferPair>}
        {gifts.length > 0 && <GiftedSealCodesList gifts={gifts} surface={HUD_GIFT_SURFACE} />}
        {code}
      </>
    ),
  };
  const tabs = SHOP_TABS.filter((key) => panels[key]);
  const shown = tabs.includes(tab) ? tab : tabs[0];

  return (
    <>
      <ShopFrame place={place} onClose={onClose}>
        <div className="shop-vault" data-shop-vault="" data-shop-tab={shown}>
          <span data-shop-tabs="">
            <HudTabs tabs={tabs.map((key) => ({ key, label: words.shop.tabs[key] }))} value={shown} onChange={setTab} />
          </span>
          {tabs.map((key) => (
            <div key={key} role="tabpanel" data-shop-panel={key} hidden={key !== shown}>
              <ShopOffers surface="hud">{panels[key]}</ShopOffers>
            </div>
          ))}
        </div>
      </ShopFrame>
      {asking?.kind === "seal" && (
        <SealConfirm
          {...payer}
          sales={seal}
          sealFor={asking.sealFor}
          onSealFor={(sealFor) => setAsking({ kind: "seal", sealFor })}
          onCheckout={onDirectCheckout}
        />
      )}
      {asking?.kind === "item" && onBuyItem && <ItemConfirm {...payer} item={asking.item} onBuyItem={onBuyItem} />}
    </>
  );
};

const PackCard = ({
  packId,
  questBonus,
  owned,
  note,
  target,
  onBuy,
}: {
  packId: ShopPackId;
  questBonus: number | null;
  owned: boolean;
  note: ReactNode;
  target: DirectPurchaseTarget;
  onBuy: (() => void) | null;
}) => (
  <OfferCard
    offer={packId}
    title={words.shop.packs[packId]}
    art={shopPackArt(packId)}
    perks={purchaseItems({ kind: "pack", packId }, questBonus)}
    owned={owned}
    savings={packSavingsPercent(packId)}
    wasCents={packRetailCents(packId)}
    prices={onBuy ? [{ dollars: SHOP_PACK_PRICE_CENTS[packId] }] : []}
    note={note}
    buy={onBuy && { target: offerTarget.direct(target), onBuy }}
  />
);

const BoughtWithDollars = ({
  packs,
  onDirectCheckout,
  onGetFragments,
}: {
  packs: readonly ShopPackId[];
  onDirectCheckout: (target: DirectPurchaseTarget) => void;
  onGetFragments: (fragments: number) => void;
}) => (
  <OfferShelves>
    <OfferSection title={words.shop.valuePacks} tiles={packs.length}>
      <OfferShelf data-shop-packs="">
        {packs.map((packId) => (
          <PackTile
            key={packId}
            packId={packId}
            buy={{
              target: offerTarget.direct({ kind: "pack", packId }),
              onBuy: () => onDirectCheckout({ kind: "pack", packId }),
            }}
          />
        ))}
      </OfferShelf>
    </OfferSection>
    <OfferSection title={words.shop.fragmentsHeading} tiles={FRAGMENT_PRODUCTS.length}>
      <OfferShelf data-fragment-packs="">
        {FRAGMENT_PRODUCTS.map(([product, pack]) => (
          <FragmentTile
            key={product}
            product={product}
            buy={{
              target: offerTarget.fragments(pack.fragments),
              onBuy: () => onGetFragments(pack.fragments),
            }}
          />
        ))}
      </OfferShelf>
    </OfferSection>
  </OfferShelves>
);

const SealNote = ({ refused, bonusNote }: { refused: SealCall | null; bonusNote: string | null }) => {
  if (refused) return <OfferNote tone="bad" line={SEAL_CALL_WORDS[refused].failed} />;
  return bonusNote !== null && <OfferNote tone="good" line={bonusNote} />;
};

type Asking =
  | { readonly kind: "seal"; readonly sealFor: SealFor }
  | { readonly kind: "item"; readonly item: ShopItemKind };

const HUD_CONFIRM_SURFACE: ShopConfirmSurface = {
  Frame: ({ question, pay, onPay, onCancel, children }) => (
    <HudModalLayer onClose={onCancel}>
      <div data-shop-confirm="" className="shop-confirm">
        <HudConfirm
          question={question}
          verb={pay.verb}
          busy={pay.busy}
          disabled={pay.disabled}
          onConfirm={onPay}
          onCancel={onCancel}
        >
          {children}
        </HudConfirm>
      </div>
    </HudModalLayer>
  ),
  SealChoice: ({ tabs, value, onChange }) => <HudTabs tabs={tabs} value={value} onChange={onChange} />,
  Line: ({ line }) => <span className="text-hud-label text-hud-muted">{line}</span>,
  OtherPay: ({ pay }) => (
    <HudButton kind="secondary" data-shop-pay={pay.kind} disabled={pay.disabled} busy={pay.busy} onClick={pay.onPay}>
      {pay.verb}
    </HudButton>
  ),
};

const SuppliesShelf = ({
  bag,
  items,
  buyingItem,
  boughtItem,
  onAsk,
}: {
  bag: Record<ShopItemKind, number>;
  items: readonly ShopItemKind[];
  buyingItem: ShopItemKind | null;
  boughtItem: ShopItemKind | null;
  onAsk: ((kind: ShopItemKind) => void) | null;
}) => (
  <OfferSection title={words.shop.gameSupplies} cue={words.shop.fragmentsOnly}>
    {boughtItem && (
      <span data-shop-bought={boughtItem}>
        <HudNotice tone="good" icon={shopItemMeaning(boughtItem)} line={words.shop.itemBought(boughtItem)} />
      </span>
    )}
    <OfferShelf data-shop-items="">
      {items.map((kind) => (
        <OfferTile
          key={kind}
          data-shop-item={kind}
          art={
            <span className="shop-offers__tile-icon">
              <Icon name={shopItemMeaning(kind)} size={64} />
            </span>
          }
          name={words.shop.items[kind].name}
          details={
            <>
              <span className="shop-offers__tile-detail">{words.shop.items[kind].detail}</span>
              {bag[kind] > 0 && (
                <span className="shop-offers__tile-held" data-held-count={bag[kind]}>
                  {words.shop.heldCount(bag[kind])}
                </span>
              )}
            </>
          }
          prices={onAsk ? [{ fragments: SHOP_ITEM_PRICE[kind] }] : []}
          buy={onAsk && { target: offerTarget.item(kind), disabled: buyingItem !== null, onBuy: () => onAsk(kind) }}
        />
      ))}
    </OfferShelf>
  </OfferSection>
);

export const ShopCodeField = ({ onGranted }: { onGranted?: (kind: RedeemCodeKind) => void }) => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const { redeem, code, typeCode, apply, refusalLine, notice } = useRedeemSealCode(owner, { onGranted });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    apply();
  };
  return (
    <form data-shop="code" className="shop-vault-code" onSubmit={submit}>
      <span className="text-hud-label text-hud-muted">{words.sealCode.haveCode}</span>
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <HudField
            aria-label={words.sealCode.label}
            placeholder={words.sealCode.placeholder}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            value={code}
            onChange={typeCode}
          />
        </span>
        <HudButton
          kind="secondary"
          size="sm"
          type="submit"
          disabled={code.trim() === ""}
          busy={redeem.isPending ? words.sealCode.redeeming : undefined}
        >
          {words.sealCode.redeem}
        </HudButton>
      </span>
      {refusalLine && <HudNotice tone="warn" line={refusalLine} />}
      {notice && <HudNotice tone="good" icon={notice.icon} line={notice.line} />}
      {redeem.isError && !refusalLine && <HudNotice tone="bad" line={failureLine("season")} retry={apply} />}
    </form>
  );
};

export const ShopOpener = createContext<(() => void) | null>(null);

export const useShopOpener = () => useContext(ShopOpener);

export const useReturnToShop = (openShop: () => void) => {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (hash !== SHOP_RETURN) return;
    openShop();
    navigate({ pathname, search }, { replace: true });
  }, [hash, navigate, openShop, pathname, search]);
};

export const useQuestBonusPercents = (): QuestBonusPercents | null => {
  const { setup } = useGame();
  useNativeRevision(SHOP_MODELS);
  const quest = setup.store.get("QuestRules", { game_id: configManager.getActiveGameId() });
  return quest ? questBonusPercents(questBonusPercent(quest)) : null;
};

const useOpenShopCheckout = (questBonusPercent: number | null) => {
  const location = useLocation();
  return (selection: ShopOrder | null) => {
    if (!allowsWebCheckout()) return;
    const game = parsePlayRoute(location);
    if (!game) return;
    useInGameShopCheckoutStore.getState().open(game, selection, questBonusPercent);
  };
};

const useResumePaymentInFlight = (openShopCheckout: (selection: null) => void) => {
  const { data: player } = useRealmsPlayer();
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !player || paymentInFlightOf(player) === null) return;
    resumed.current = true;
    openShopCheckout(null);
  }, [openShopCheckout, player]);
};

const bonusNoteOf = (
  percents: QuestBonusPercents | null,
  source: QuestBonusSource | null | undefined,
): string | null => {
  if (percents === null || !source || source === "boost") return null;
  const held = questBonusFrom(percents, source);
  const holder = words.questBonusHolders[source];
  return held < percents.full ? words.shop.bonusRaised(holder, held, percents.full) : words.shop.bonusHeld(holder);
};

function useShopReading(
  realm: NativeRows["Structure"],
): Omit<ShopViewProps, "place" | "code" | "onGetFragments" | "onDirectCheckout" | "onClose"> | null {
  const { setup, account } = useGame();
  const queryClient = useQueryClient();
  const identity = useIdentitySession();
  const identityOwner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const now = useCurrentBlockTimestamp();
  useNativeRevision(SHOP_MODELS);
  const percents = useQuestBonusPercents();
  const fragments = useFragmentsHeld();
  const canBuySeal = useFragmentCommandEnabled("BuySeal");
  const canBuyGiftSeal = useFragmentCommandEnabled("BuyGiftSeal");
  const canBuyItem = useFragmentCommandEnabled("BuyItem");
  const canSpendGlory = useFragmentCommandEnabled("SpendGlory");
  const race = useAspectBoard().known?.race;
  const buyingItem = useInFlight("shopItem", ITEM_ACTION_KEY) ?? null;
  const [boughtItem, setBoughtItem] = useState<ShopItemKind | null>(null);
  const gameId = configManager.getActiveGameId();
  const sealPayment = useSealPayment(gameId);
  const owner = BigInt(account.account.address);
  const giftPurchaseCount = readGiftSealPurchaseCount(setup.store, gameId, owner);
  const giftsQuery = useGiftedSealCodes(identityOwner, { gameId, count: giftPurchaseCount });
  useEffect(() => {
    if (giftPurchaseCount > 0) void invalidateGiftedSealCodes(queryClient, identityOwner);
  }, [giftPurchaseCount, identityOwner, queryClient]);
  const seal = readSeasonPass(setup.store, gameId, owner);
  const bag = readAccountItems(setup.store, gameId, owner);
  const items = shopItemKindsIn(setup.store, gameId);
  const welcomeClaimed = readPackClaimed(setup.store, gameId, owner, "Welcome");

  const buySeal = () =>
    paySealOnce(gameId, "buy_seal", () =>
      untilSettled(setup.systemCalls.buy_seal({ signer: account.account as unknown as Account })),
    )
      .then(playOnApplied("shop.reward"))
      .catch((error: unknown) => toast.failed(error, words.shop.passFailed));

  const buyGiftSeal = () =>
    paySealOnce(gameId, "buy_gift_seal", () =>
      untilSettled(setup.systemCalls.buy_gift_seal({ signer: account.account as unknown as Account })),
    )
      .then(playOnApplied("shop.reward"))
      .then(() => {
        void invalidateGiftedSealCodes(queryClient, identityOwner);
      })
      .catch((error: unknown) => toast.failed(error, words.shop.giftFailed));

  const buyItem = (kind: ShopItemKind) => {
    setBoughtItem(null);
    return payOnce("shopItem", ITEM_ACTION_KEY, kind, () =>
      setup.systemCalls.buy_item({
        signer: account.account as unknown as Account,
        itemKind: kind,
        quantity: 1,
      }),
    )
      .then(playOnApplied("shop.buy"))
      .then((settled) => {
        if (settled !== null) setBoughtItem(kind);
      })
      .catch((error: unknown) => toast.failed(error, words.shop.itemFailed));
  };

  const spendGlory = (glory: number) =>
    untilSettled(
      setup.systemCalls.spend_glory({
        signer: account.account as unknown as Account,
        home: Number(realm.entity_id),
        amount: glory,
      }),
    )
      .then(() => true)
      .catch((error: unknown) => {
        toast.failed(error, words.shop.gloryFailed);
        return false;
      });

  if (fragments === null) return null;
  const heldGlory = race ? Math.floor(ownHeldGlory(race) ?? 0) : 0;
  const bonusSource = readQuestBonus(setup.store, realm, owner, now).known?.source;
  return {
    fragments,
    glory: canSpendGlory && heldGlory > 0 ? { held: heldGlory, spend: spendGlory } : null,
    pass: seal.known
      ? seal.known.present
        ? { held: true }
        : { held: false, onBuy: canBuySeal ? buySeal : null }
      : null,
    questBonus: percents?.full ?? null,
    bonusNote: bonusNoteOf(percents, bonusSource),
    bag,
    items,
    packs: shopPacksOffered(currentSeasonIn(setup.store)),
    welcomeClaimed,
    buyingItem,
    boughtItem,
    sealPayment,
    gifts: giftsQuery.data?.gifts ?? [],
    onBuyItem: canBuyItem ? buyItem : null,
    onBuyGiftSeal: canBuyGiftSeal ? buyGiftSeal : null,
  };
}

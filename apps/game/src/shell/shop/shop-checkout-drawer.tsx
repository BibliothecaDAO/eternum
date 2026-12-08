import "@/ui/design-system/kit/app-sheet.css";
import "./fragments-page.css";

import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { IdentityRequestError, type ShopPaymentMethods } from "@realms-world/identity";
import { STORE_PRODUCTS } from "@bibliothecadao/types";

import { playSound } from "@/audio/sound-cues";
import { identityClient } from "@/hooks/context/identity-session";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { shortAddress } from "@/ui/design-system/kit/address";
import { AppButton, AppFigure, AppIconButton, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { useSheetCloses } from "@/ui/design-system/kit/sheet-closes";
import {
  CLOSE,
  FRAGMENTS_PAGE_WORDS,
  SHOP_WORDS,
  TRY_AGAIN,
  VALUE_WORDS,
  WALLET_WORDS,
} from "@/ui/design-system/kit/words";

import { useLayout } from "../frame/layout";
import { useAwaitDirectoryBlock, useDirectory } from "../herald";
import { Loading } from "../loading";
import { SignedInOnly } from "../profile/profile-pages";
import { linkWalletHref } from "../profile/settings-route";
import { returnPathOf } from "../return-path";
import { invalidateWalletBalances } from "../value/use-lords-balance";
import { heldText, symbolOf, useHoldings, type Holding } from "../profile/wallet-holdings";
import { usePayer, type PayerKey, type PayerSource } from "../value/use-payer";
import { WalletUnread } from "../value/wallet-unread";
import {
  availableRails,
  isWalletRailOffered,
  directTargetCents,
  purchaseSummary,
  shopRefusalOf,
  cancelCheckoutLabel,
  purchaseShowcase,
  type PaymentRailKey,
  type ShopGameRef,
} from "./fragment-payment";
import {
  forgetPaymentInFlight,
  keepPaymentInFlight,
  paymentInFlightOf,
  paymentStatusOf,
  reportPayment,
  usePaymentInFlight,
  type PaymentInFlight,
} from "./payment-in-flight";
import { CheckoutFailure } from "./checkout-failure";
import type { DirectPurchaseTarget } from "./fragments-route";
import {
  DEFAULT_FRAGMENT_BUNDLE,
  SHOP_RETURN,
  useInGameShopCheckoutStore,
  type CheckoutSelection,
  type InGameShopCheckoutRequest,
} from "./in-game-checkout-store";
import type { FragmentQuote } from "./pay-tokens";
import { PayWith } from "./pay-with";
import { CheckoutProduct } from "@/ui/features/frontier/shop/shop-offers";
import { GiftReveal, RewardReveal } from "@/ui/features/frontier/shop/reward-reveal";

const StripeCheckout = lazy(() => import("./stripe-checkout"));
const EvmCheckout = lazy(() => import("./evm-checkout"));
const SolanaCheckout = lazy(() => import("./solana-checkout"));
const LayerswapCheckout = lazy(() => import("./layerswap-checkout"));

const PACKS = Object.values(STORE_PRODUCTS);
const POLL_MS = 3_000;

const RAIL_ICONS = {
  stripe: "card",
  starknet: "strk",
  evm: "brand-eth",
  solana: "brand-sol",
} as const satisfies Record<PaymentRailKey, IconMeaning>;

const RAIL_NOTES: Partial<Record<PaymentRailKey, string>> = FRAGMENTS_PAGE_WORDS.railNotes;

type Paying =
  | {
      readonly rail: "starknet";
      readonly fragments: number;
      readonly cents: number;
      readonly quote: FragmentQuote;
      readonly target?: DirectPurchaseTarget;
    }
  | {
      readonly rail: "stripe" | "evm" | "solana";
      readonly fragments: number;
      readonly target?: DirectPurchaseTarget;
    };

export interface CheckoutWalletState {
  readonly payer: string | null | undefined;
  readonly sources: readonly PayerSource[];
  readonly chosen: PayerKey | null;
  readonly choose: (key: PayerKey) => void;
  readonly failed: boolean;
  readonly retry: () => void;
  readonly linkWalletTo: string;
}

export const useCheckoutWallet = (linkWalletTo: string): { wallet: CheckoutWalletState; passkey: boolean } => {
  const { passkey, ...payer } = usePayer();
  return { wallet: { ...payer, linkWalletTo }, passkey };
};

export interface ShopCheckoutController {
  readonly selection: CheckoutSelection | null;
  readonly paying: Paying | null;
  readonly inFlight: PaymentInFlight | null;
  readonly methods: ShopPaymentMethods | undefined;
  readonly activeRailReady: boolean;
  readonly drawerVisible: boolean;
  readonly openDirect: (target: DirectPurchaseTarget) => void;
  readonly openFragments: (fragments: number) => void;
  readonly select: (selection: CheckoutSelection | null) => void;
  readonly startPaying: (paying: Paying | null) => void;
  readonly closeDrawer: () => void;
  readonly askingPayment: (payment: PaymentInFlight) => () => void;
  readonly recordPayment: (payment: PaymentInFlight) => void;
  readonly resetAfterDelivery: () => void;
  readonly settlePayment: () => void;
}

export function useShopCheckout({
  account,
  game,
  payer,
  webCheckout,
  initialSelection,
  onDismiss,
}: {
  account: string;
  game: ShopGameRef | null;
  payer: string | null | undefined;
  webCheckout: boolean;
  initialSelection: CheckoutSelection | null;
  onDismiss?: () => void;
}): ShopCheckoutController {
  const queryClient = useQueryClient();
  const confirmedBlock = useRef(0);
  confirmedBlock.current = useDirectory().data?.confirmedBlock ?? 0;
  const awaitDirectoryBlock = useAwaitDirectoryBlock();
  const [selection, setSelection] = useState<CheckoutSelection | null>(initialSelection);
  const [paying, setPaying] = useState<Paying | null>(null);
  const stored = usePaymentInFlight(account);
  const [revealing, setRevealing] = useState<PaymentInFlight | null>(null);
  const [deliveryDismissed, setDeliveryDismissed] = useState(false);
  const inFlight = stored ?? revealing;
  const methodsQuery = useQuery({
    queryKey: ["shopPaymentMethods"],
    queryFn: () => identityClient.shopPaymentMethods(),
    enabled: webCheckout,
    retry: false,
  });
  const methods = methodsQuery.data;
  const canBuyNow = webCheckout && game !== null;
  const activeRailReady = canRenderActiveRail(paying, game, payer ?? null, methods);
  const drawerVisible =
    webCheckout && (inFlight !== null ? !deliveryDismissed : activeRailReady || (selection !== null && game !== null));

  const closeDrawer = useCallback(() => {
    setPaying(null);
    setSelection(null);
    if (stored) setDeliveryDismissed(true);
    else setRevealing(null);
    onDismiss?.();
  }, [onDismiss, stored]);

  const open = useCallback(
    (next: CheckoutSelection) => {
      if (stored) {
        setDeliveryDismissed(false);
        return;
      }
      if (!canBuyNow) return;
      setRevealing(null);
      setDeliveryDismissed(false);
      setPaying(null);
      setSelection(next);
    },
    [canBuyNow, stored],
  );
  const openDirect = useCallback((target: DirectPurchaseTarget) => open({ kind: "direct", target }), [open]);
  const openFragments = useCallback((fragments: number) => open({ kind: "fragments", fragments }), [open]);

  const askingPayment = useCallback(
    (payment: PaymentInFlight) => {
      keepPaymentInFlight(account, payment);
      setDeliveryDismissed(false);
      return () => forgetPaymentInFlight(account);
    },
    [account],
  );

  const recordPayment = useCallback(
    (payment: PaymentInFlight) => {
      keepPaymentInFlight(account, payment);
      reportPayment(payment);
      void invalidateWalletBalances(queryClient);
      setPaying(null);
      setSelection(null);
      setDeliveryDismissed(false);
    },
    [account, queryClient],
  );

  const resetAfterDelivery = useCallback(() => {
    forgetPaymentInFlight(account);
    setRevealing(null);
    setDeliveryDismissed(false);
    setPaying(null);
    setSelection(null);
    onDismiss?.();
  }, [account, onDismiss]);

  const settlePayment = useCallback(() => {
    const settled = paymentInFlightOf(account);
    if (settled) setRevealing(settled);
    void invalidateWalletBalances(queryClient);
    awaitDirectoryBlock(confirmedBlock.current + 1);
  }, [account, queryClient, awaitDirectoryBlock]);

  useEffect(() => {
    if (revealing && stored?.quoteId === revealing.quoteId) forgetPaymentInFlight(account);
  }, [account, revealing, stored]);

  return {
    selection,
    paying,
    inFlight,
    methods,
    activeRailReady,
    drawerVisible,
    openDirect,
    openFragments,
    select: setSelection,
    startPaying: setPaying,
    closeDrawer,
    askingPayment,
    recordPayment,
    resetAfterDelivery,
    settlePayment,
  };
}

export const ShopCheckoutDrawer = ({
  checkout,
  game,
  questBonusPercent,
  wallet,
  passkey,
  phone,
  onDone,
}: {
  checkout: ShopCheckoutController;
  game: ShopGameRef | null;
  questBonusPercent: number | null;
  wallet: CheckoutWalletState;
  passkey: boolean;
  phone: boolean;
  onDone?: () => void;
}) => {
  if (!checkout.drawerVisible) return null;
  return (
    <CheckoutDrawer phone={phone} onClose={checkout.closeDrawer}>
      {checkout.inFlight ? (
        <Delivery
          questBonusPercent={questBonusPercent}
          inFlight={checkout.inFlight}
          onSettled={checkout.settlePayment}
          onAgain={checkout.resetAfterDelivery}
          onDone={onDone}
        />
      ) : checkout.activeRailReady && checkout.paying ? (
        <ActiveRailStep
          game={game}
          paying={checkout.paying}
          payer={wallet.payer ?? null}
          passkey={passkey}
          methods={checkout.methods}
          onAsking={checkout.askingPayment}
          onPaid={checkout.recordPayment}
          onCancel={() => checkout.startPaying(null)}
        />
      ) : checkout.selection && game ? (
        checkout.selection.kind === "direct" ? (
          <DirectCheckout
            key={checkout.selection.target.kind === "seal" ? "seal" : checkout.selection.target.packId}
            game={game}
            questBonusPercent={questBonusPercent}
            target={checkout.selection.target}
            wallet={wallet}
            methods={checkout.methods}
            onPriced={checkout.startPaying}
            onClear={() => checkout.select({ kind: "fragments", fragments: DEFAULT_FRAGMENT_BUNDLE })}
          />
        ) : (
          <FragmentBundleCheckout
            game={game}
            fragments={checkout.selection.fragments}
            wallet={wallet}
            methods={checkout.methods}
            onPickFragments={(fragments) => checkout.select({ kind: "fragments", fragments })}
            onPriced={checkout.startPaying}
          />
        )
      ) : null}
    </CheckoutDrawer>
  );
};

export const InGameShopCheckoutHost = () => {
  const request = useInGameShopCheckoutStore((state) => state.request);
  const close = useInGameShopCheckoutStore((state) => state.close);
  useEffect(() => {
    return () => {
      useInGameShopCheckoutStore.getState().close();
    };
  }, []);
  if (!allowsWebCheckout() || !request) return null;
  return <ActiveInGameShopCheckout key={request.nonce} request={request} onClose={close} />;
};

const ActiveInGameShopCheckout = ({
  request,
  onClose,
}: {
  request: InGameShopCheckoutRequest;
  onClose: () => void;
}) => {
  const phone = useLayout() === "phone";
  return (
    <SignedInOnly
      fallback={(card) => (
        <CheckoutDrawer phone={phone} onClose={onClose}>
          {card}
        </CheckoutDrawer>
      )}
    >
      {(account) => <SignedInGameShopCheckout account={account} request={request} phone={phone} onClose={onClose} />}
    </SignedInOnly>
  );
};

const SignedInGameShopCheckout = ({
  account,
  request,
  phone,
  onClose,
}: {
  account: string;
  request: InGameShopCheckoutRequest;
  phone: boolean;
  onClose: () => void;
}) => {
  const location = useLocation();
  const { wallet, passkey } = useCheckoutWallet(linkWalletHref(`${returnPathOf(location)}${SHOP_RETURN}`));
  const payer = wallet.payer;
  const checkout = useShopCheckout({
    account,
    game: request.game,
    payer,
    webCheckout: true,
    initialSelection: request.selection,
    onDismiss: onClose,
  });
  return (
    <ShopCheckoutDrawer
      checkout={checkout}
      game={request.game}
      questBonusPercent={request.questBonusPercent}
      wallet={wallet}
      passkey={passkey}
      phone={phone}
    />
  );
};

const CheckoutDrawer = ({ phone, onClose, children }: { phone: boolean; onClose: () => void; children: ReactNode }) => {
  useSheetCloses(onClose);
  return (
    <div
      data-surface="shell"
      className={phone ? "shop-drawer-scrim shop-drawer-scrim--sheet" : "shop-drawer-scrim"}
      data-shop-drawer-scrim
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={FRAGMENTS_PAGE_WORDS.directCheckoutHeading}
        className={phone ? "shop-drawer shop-drawer--sheet" : "shop-drawer"}
        data-shop-checkout-drawer
      >
        <div className="shop-drawer__head">
          <span className="shop-drawer__title">
            <Icon name="shop" size={24} />
            <span>{FRAGMENTS_PAGE_WORDS.directCheckoutHeading}</span>
          </span>
          <AppIconButton icon="close" label={CLOSE} onClick={onClose} />
        </div>
        <div className="shop-drawer__body">{children}</div>
      </div>
    </div>
  );
};

const canRenderActiveRail = (
  paying: Paying | null,
  game: ShopGameRef | null,
  payer: string | null,
  methods: ShopPaymentMethods | undefined,
): boolean => {
  if (!paying) return false;
  if (paying.rail === "starknet") return payer !== null;
  if (!game) return false;
  if (paying.rail === "stripe") return Boolean(methods?.stripe);
  return methods !== undefined && isWalletRailOffered(methods, paying.rail);
};

const ActiveRailStep = ({
  game,
  paying,
  payer,
  passkey,
  methods,
  onAsking,
  onPaid,
  onCancel,
}: {
  game: ShopGameRef | null;
  paying: Paying;
  payer: string | null;
  passkey: boolean;
  methods: ShopPaymentMethods | undefined;
  onAsking: (payment: PaymentInFlight) => () => void;
  onPaid: (payment: PaymentInFlight) => void;
  onCancel: () => void;
}) => {
  if (paying.rail === "starknet" && payer)
    return (
      <Pay payer={payer} passkey={passkey} paying={paying} onAsking={onAsking} onPaid={onPaid} onCancel={onCancel} />
    );
  if (game && paying.rail === "stripe" && methods?.stripe) {
    return (
      <Suspense fallback={<Loading />}>
        <StripeCheckout
          game={game}
          fragments={paying.fragments}
          target={paying.target}
          publishableKey={methods.stripe.publishableKey}
          onPaid={onPaid}
          onCancel={onCancel}
        />
      </Suspense>
    );
  }
  const family = paying.rail === "evm" || paying.rail === "solana" ? paying.rail : null;
  if (game && family && methods?.layerswap?.families.includes(family)) {
    return (
      <Suspense fallback={<Loading />}>
        <LayerswapCheckout
          game={game}
          privyAppId={methods.layerswap.privyAppId}
          family={family}
          directEvm={family === "evm" ? (methods.evm ?? undefined) : undefined}
          fragments={paying.fragments}
          target={paying.target}
          onPaid={onPaid}
          onCancel={onCancel}
        />
      </Suspense>
    );
  }
  if (game && paying.rail === "evm" && methods?.evm) {
    return (
      <Suspense fallback={<Loading />}>
        <EvmCheckout
          game={game}
          privyAppId={methods.evm.privyAppId}
          chainId={methods.evm.chainId}
          tokens={methods.evm.tokens}
          fragments={paying.fragments}
          target={paying.target}
          onPaid={onPaid}
          onCancel={onCancel}
        />
      </Suspense>
    );
  }
  if (game && paying.rail === "solana" && methods?.solana) {
    return (
      <Suspense fallback={<Loading />}>
        <SolanaCheckout
          game={game}
          privyAppId={methods.solana.privyAppId}
          cluster={methods.solana.cluster}
          tokens={methods.solana.tokens}
          fragments={paying.fragments}
          target={paying.target}
          onPaid={onPaid}
          onCancel={onCancel}
        />
      </Suspense>
    );
  }
  return null;
};

const useShopRailPay = ({
  game,
  wallet,
  methods,
  purchase,
  onPriced,
}: {
  game: ShopGameRef;
  wallet: CheckoutWalletState;
  methods: ShopPaymentMethods | undefined;
  purchase: number | DirectPurchaseTarget;
  onPriced: (paying: Paying) => void;
}) => {
  const navigate = useNavigate();
  const [waitingWallet, setWaitingWallet] = useState(false);
  const [chosenRail, setChosenRail] = useState<PaymentRailKey | null>(null);
  const target = typeof purchase === "number" ? undefined : purchase;
  const rails = availableRails(methods);
  const activeRail: PaymentRailKey = chosenRail && rails.includes(chosenRail) ? chosenRail : (rails[0] ?? "starknet");
  const fragments = typeof purchase === "number" ? purchase : 0;
  const price = useMutation({
    mutationFn: (wanted: number | DirectPurchaseTarget) => identityClient.priceFragments(game, wanted),
  });
  const { mutate: requestPrice } = price;

  useEffect(() => {
    if (!waitingWallet || activeRail !== "starknet") return;
    if (wallet.failed) {
      setWaitingWallet(false);
      return;
    }
    if (wallet.payer === null) {
      setWaitingWallet(false);
      navigate(wallet.linkWalletTo);
      return;
    }
    if (wallet.payer) {
      setWaitingWallet(false);
      requestPrice(purchase, {
        onSuccess: ({ fragments: priced, cents, quote }) =>
          quote && onPriced({ rail: "starknet", fragments: priced, cents, quote, ...(target ? { target } : {}) }),
      });
    }
  }, [
    waitingWallet,
    activeRail,
    wallet.failed,
    wallet.payer,
    wallet.linkWalletTo,
    purchase,
    target,
    navigate,
    requestPrice,
    onPriced,
  ]);

  const pay = () => {
    if (activeRail !== "starknet") {
      onPriced({ rail: activeRail, fragments, ...(target ? { target } : {}) });
      return;
    }
    if (wallet.payer === null) {
      navigate(wallet.linkWalletTo);
      return;
    }
    if (wallet.payer === undefined) {
      setWaitingWallet(true);
      return;
    }
    requestPrice(purchase, {
      onSuccess: ({ fragments: priced, cents, quote }) =>
        quote && onPriced({ rail: "starknet", fragments: priced, cents, quote, ...(target ? { target } : {}) }),
    });
  };

  const busy = waitingWallet
    ? FRAGMENTS_PAGE_WORDS.walletPending
    : price.isPending
      ? FRAGMENTS_PAGE_WORDS.pricing
      : undefined;

  return { rails, activeRail, setChosenRail, price, busy, pay };
};

const DirectCheckout = ({
  game,
  questBonusPercent,
  target,
  wallet,
  methods,
  onPriced,
  onClear,
}: {
  game: ShopGameRef;
  questBonusPercent: number | null;
  target: DirectPurchaseTarget;
  wallet: CheckoutWalletState;
  methods: ShopPaymentMethods | undefined;
  onPriced: (paying: Paying) => void;
  onClear: () => void;
}) => {
  const summary = purchaseSummary(0, target);
  const showcase = purchaseShowcase(0, target, questBonusPercent);
  const cents = directTargetCents(target);
  const { rails, activeRail, setChosenRail, price, busy, pay } = useShopRailPay({
    game,
    wallet,
    methods,
    purchase: target,
    onPriced,
  });
  const refusal = shopRefusalOf(price.error);

  return (
    <div className="shop-stage" data-direct-checkout={target.kind === "seal" ? "seal" : `pack:${target.packId}`}>
      <CheckoutProduct
        art={showcase.art}
        title={showcase.title}
        cents={cents}
        rewards={showcase.rewards}
        note={target.gift ? SHOP_WORDS.giftNote : undefined}
      />
      {rails.length > 1 && <RailSelector rails={rails} active={activeRail} onSelect={setChosenRail} />}
      {price.data && !price.data.quote && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.noPrice} />}
      {refusal && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.refused[refusal]} />}
      {isDailyCap(price.error) && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.dailyCap} />}
      {price.isError && !refusal && !isDailyCap(price.error) && (
        <CheckoutFailure step="price" error={price.error} retry={pay} />
      )}
      <CheckoutFoot summary={summary} activeRail={activeRail} wallet={wallet} busy={busy} onPay={pay} />
      <AppButton kind="quiet" className="w-full" data-clear-direct-target="" onClick={onClear}>
        {FRAGMENTS_PAGE_WORDS.buyFragmentsInstead}
      </AppButton>
    </div>
  );
};

const FragmentBundleCheckout = ({
  game,
  fragments,
  wallet,
  methods,
  onPickFragments,
  onPriced,
}: {
  game: ShopGameRef;
  fragments: number;
  wallet: CheckoutWalletState;
  methods: ShopPaymentMethods | undefined;
  onPickFragments: (fragments: number) => void;
  onPriced: (paying: Paying) => void;
}) => {
  const { rails, activeRail, setChosenRail, price, busy, pay } = useShopRailPay({
    game,
    wallet,
    methods,
    purchase: fragments,
    onPriced,
  });
  const refusal = shopRefusalOf(price.error);

  return (
    <div className="shop-stage" data-fragment-checkout>
      <div className="shop-drawer-bundles" data-drawer-fragment-packs>
        {PACKS.map((pack) => {
          const active = pack.fragments === fragments;
          return (
            <button
              key={pack.fragments}
              type="button"
              className="app-choice shop-pack"
              aria-pressed={active}
              onClick={() => onPickFragments(pack.fragments)}
            >
              <span className="shop-pack__art" aria-hidden="true">
                <Icon name="fragment" size={44} />
              </span>
              <span className="shop-pack__info">
                <span className="shop-pack__title">{FRAGMENTS_PAGE_WORDS.pack(pack.fragments)}</span>
              </span>
              <span className="shop-pack__price">{FRAGMENTS_PAGE_WORDS.price(pack.cents)}</span>
            </button>
          );
        })}
      </div>
      {rails.length > 1 && <RailSelector rails={rails} active={activeRail} onSelect={setChosenRail} />}
      {price.data && !price.data.quote && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.noPrice} />}
      {refusal && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.refused[refusal]} />}
      {isDailyCap(price.error) && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.dailyCap} />}
      {price.isError && !refusal && !isDailyCap(price.error) && (
        <CheckoutFailure step="price" error={price.error} retry={pay} />
      )}
      <CheckoutFoot
        summary={purchaseSummary(fragments)}
        activeRail={activeRail}
        wallet={wallet}
        busy={busy}
        onPay={pay}
      />
    </div>
  );
};

const RailSelector = ({
  rails,
  active,
  onSelect,
}: {
  rails: readonly PaymentRailKey[];
  active: PaymentRailKey;
  onSelect: (rail: PaymentRailKey) => void;
}) => (
  <div className="shop-rails" data-payment-rails>
    <span className="text-app-label text-app-muted">{FRAGMENTS_PAGE_WORDS.paymentMethodLabel}</span>
    <div className="shop-rails__grid">
      {rails.map((rail) => (
        <button
          key={rail}
          type="button"
          className="app-choice shop-rail"
          data-rail={rail}
          aria-pressed={active === rail}
          onClick={() => onSelect(rail)}
        >
          <Icon name={RAIL_ICONS[rail]} size={32} />
          <span className="shop-rail__words">
            <span className="shop-rail__name">{FRAGMENTS_PAGE_WORDS.rails[rail]}</span>
            {RAIL_NOTES[rail] && <span className="shop-rail__note">{RAIL_NOTES[rail]}</span>}
          </span>
        </button>
      ))}
    </div>
  </div>
);

const CheckoutFoot = ({
  summary,
  activeRail,
  wallet,
  busy,
  onPay,
}: {
  summary: ReturnType<typeof purchaseSummary>;
  activeRail: PaymentRailKey;
  wallet: CheckoutWalletState;
  busy?: string;
  onPay: () => void;
}) => {
  const starknet = activeRail === "starknet";
  return (
    <div className="shop-checkout">
      {starknet && wallet.sources.length > 0 && <PayerChoice wallet={wallet} />}
      {starknet && wallet.payer === undefined && wallet.failed ? (
        <WalletUnread onRetry={wallet.retry} />
      ) : (
        <>
          <AppButton kind="primary" size="lg" icon={summary.icon} className="w-full" busy={busy} onClick={onPay}>
            {FRAGMENTS_PAGE_WORDS.pay(summary.cents)}
          </AppButton>
          {starknet && wallet.payer === null && (
            <p className="shop-wallet-note" data-wallet-deferred>
              {FRAGMENTS_PAGE_WORDS.noWalletNote}
            </p>
          )}
        </>
      )}
    </div>
  );
};

const PAYER_NAMES = {
  realms: WALLET_WORDS.realmsWallet,
  payout: WALLET_WORDS.payoutWallet,
} as const satisfies Record<PayerKey, string>;

const PayerChoice = ({ wallet }: { wallet: CheckoutWalletState }) => (
  <div className="shop-rails__grid" role="group" aria-label={WALLET_WORDS.yourWallet} data-payers>
    {wallet.sources.map((source) => (
      <PayerRow
        key={source.key}
        source={source}
        chosen={wallet.chosen === source.key}
        onChoose={() => wallet.choose(source.key)}
      />
    ))}
  </div>
);

const PayerRow = ({ source, chosen, onChoose }: { source: PayerSource; chosen: boolean; onChoose: () => void }) => {
  const held = heldLineOf(useHoldings(source.address)?.holdings ?? []);
  return (
    <button
      type="button"
      className="app-choice shop-rail"
      data-payer={source.key}
      aria-pressed={chosen}
      onClick={onChoose}
    >
      <Icon name="backpack" size={32} />
      <span className="shop-rail__words">
        <span className="shop-rail__name">{PAYER_NAMES[source.key]}</span>
        <span className="shop-rail__note">{shortAddress(source.address)}</span>
        {held && (
          <span className="shop-rail__note" data-payer-held>
            {held}
          </span>
        )}
      </span>
    </button>
  );
};

const heldLineOf = (holdings: readonly Holding[]) =>
  holdings
    .filter(({ balance }) => balance > 0n)
    .map((holding) => `${heldText(holding)} ${symbolOf(holding)}`)
    .join(" · ");

const Pay = ({
  payer,
  passkey,
  paying,
  onAsking,
  onPaid,
  onCancel,
}: {
  payer: string;
  passkey: boolean;
  paying: Extract<Paying, { rail: "starknet" }>;
  onAsking: (payment: PaymentInFlight) => () => void;
  onPaid: (payment: PaymentInFlight) => void;
  onCancel: () => void;
}) => {
  const asked = useRef<string | null>(null);
  const payment = (hash: string | null): PaymentInFlight => ({
    quoteId: paying.quote.id,
    rail: "starknet",
    fragments: paying.fragments,
    ...(paying.target ? { target: paying.target } : {}),
    owner: payer,
    nonce: asked.current,
    hash,
    expiresAt: paying.quote.expiresAt,
    at: Date.now(),
  });
  const summary = purchaseSummary(paying.fragments, paying.target);
  return (
    <AppPanel icon={summary.icon} title={summary.label}>
      <div className="flex flex-col gap-3" data-fragment-quote={paying.quote.id}>
        <AppFigure tone="gold" value={FRAGMENTS_PAGE_WORDS.price(paying.cents)} />
        <PayWith
          payer={payer}
          passkey={passkey}
          quote={paying.quote}
          cents={paying.cents}
          onAsking={(nonce) => {
            asked.current = nonce;
            return onAsking(payment(null));
          }}
          onSent={(hash) => onPaid(payment(hash))}
        />
        <AppButton kind="quiet" onClick={onCancel}>
          {cancelCheckoutLabel(paying.target)}
        </AppButton>
      </div>
    </AppPanel>
  );
};

const Delivery = ({
  questBonusPercent,
  inFlight,
  onSettled,
  onAgain,
  onDone,
}: {
  questBonusPercent: number | null;
  inFlight: PaymentInFlight;
  onSettled: () => void;
  onAgain: () => void;
  onDone?: () => void;
}) => {
  const payment = useQuery({
    queryKey: ["paymentStatus", inFlight.quoteId],
    queryFn: () => paymentStatusOf(inFlight),
    refetchInterval: (query) => (query.state.data?.state === "delivered" || !query.state.data ? false : POLL_MS),
    retry: false,
  });
  const showcase = purchaseShowcase(inFlight.fragments, inFlight.target, questBonusPercent);
  const refusal = shopRefusalOf(payment.error);
  const terminalRefusal = refusal !== null && refusal !== "quote_expired";
  const delivered = payment.data?.state === "delivered";
  useEffect(() => {
    if (delivered) playSound("shop.reward");
  }, [delivered]);
  useEffect(() => {
    if (delivered || terminalRefusal) onSettled();
  }, [delivered, terminalRefusal, onSettled]);
  if (refusal)
    return (
      <div className="flex flex-col gap-3">
        <AppNotice tone="bad" line={FRAGMENTS_PAGE_WORDS.refused[refusal]} />
        {refusal === "quote_expired" && (
          <AppButton kind="primary" onClick={() => void payment.refetch()}>
            {TRY_AGAIN}
          </AppButton>
        )}
        <AppButton kind="secondary" onClick={onAgain}>
          {FRAGMENTS_PAGE_WORDS.title}
        </AppButton>
      </div>
    );
  if (payment.isError)
    return <CheckoutFailure step="check" error={payment.error} retry={() => void payment.refetch()} />;
  const progress = payment.data?.progress;
  if (!delivered && progress)
    return (
      <Waiting
        line={FRAGMENTS_PAGE_WORDS.confirmingBlocks(Math.min(progress.confirmations, progress.needed), progress.needed)}
      />
    );
  if (payment.data?.state === "awaiting") return <Waiting line={VALUE_WORDS.onItsWay} />;
  if (!delivered)
    return <Waiting line={inFlight.target ? FRAGMENTS_PAGE_WORDS.deliveringItem : FRAGMENTS_PAGE_WORDS.delivering} />;
  const deliveredAs = inFlight.target ? inFlight.target.kind : String(inFlight.fragments);
  if (inFlight.target?.gift)
    return (
      <GiftReveal
        title={showcase.revealTitle}
        art={showcase.art}
        name={purchaseSummary(0, inFlight.target).label}
        giftEventId={payment.data?.giftEventId ?? null}
        delivered={deliveredAs}
        onDone={onDone ?? onAgain}
      />
    );
  return (
    <RewardReveal
      title={showcase.revealTitle}
      art={showcase.art}
      rewards={showcase.rewards}
      delivered={deliveredAs}
      onCollect={onDone ?? onAgain}
    />
  );
};

const Waiting = ({ line }: { line: string }) => (
  <div className="flex flex-col gap-2" data-checkout-waiting>
    <AppNotice line={line} />
    <p className="shop-wallet-note">{FRAGMENTS_PAGE_WORDS.safeToClose}</p>
  </div>
);

const isDailyCap = (error: unknown) => error instanceof IdentityRequestError && error.code === "daily_cap";

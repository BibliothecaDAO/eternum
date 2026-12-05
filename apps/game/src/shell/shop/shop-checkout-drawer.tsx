import "@/ui/design-system/kit/app-sheet.css";
import "./fragments-page.css";

import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { IdentityRequestError, type ShopPaymentMethods, type SignInOptions } from "@realms-world/identity";
import { STORE_PRODUCTS } from "@bibliothecadao/types";
import { isCardPayable } from "@bibliothecadao/eternum/game-client";

import { playSound } from "@/audio/sound-cues";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { shortAddress } from "@/ui/design-system/kit/address";
import { AppButton, AppFigure, AppIconButton, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { useSheetCloses } from "@/ui/design-system/kit/sheet-closes";
import {
  CHECKOUT_METHOD_WORDS,
  CLOSE,
  FRAGMENTS_PAGE_WORDS,
  SHOP_WORDS,
  TRY_AGAIN,
  VALUE_WORDS,
  WALLET_WORDS,
} from "@/ui/design-system/kit/words";
import { failureSentence } from "@/ui/modules/identity/identity-failures";

import { useLayout } from "../frame/layout";
import { useAwaitDirectoryBlock, useDirectory } from "../herald";
import { Loading } from "../loading";
import { SignedInOnly } from "../profile/profile-pages";
import { invalidateWalletBalances } from "../value/use-lords-balance";
import { usePayingWallets, type PayingWallets } from "../value/use-payer";
import { WalletUnread } from "../value/wallet-unread";
import {
  availableMethods,
  directTargetCents,
  purchaseSummary,
  shopRefusalOf,
  cancelCheckoutLabel,
  purchaseShowcase,
  type CheckoutMethod,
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
import type { DirectPurchaseTarget } from "./fragments-route";
import {
  DEFAULT_FRAGMENT_BUNDLE,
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
const WalletPicker = lazy(() =>
  import("@/shell/value/wallet-actions").then((module) => ({ default: module.WalletPicker })),
);

const PACKS = Object.values(STORE_PRODUCTS);
const POLL_MS = 3_000;

const METHOD_ICONS = {
  realms: "backpack",
  stripe: "fragment",
  evm: "brand-eth",
  solana: "brand-sol",
  starknet: "strk",
} as const satisfies Record<CheckoutMethod, IconMeaning>;

type Paying =
  | {
      readonly rail: "starknet";
      readonly payer: string;
      readonly passkey: boolean;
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
  webCheckout,
  initialSelection,
  onDismiss,
}: {
  account: string;
  game: ShopGameRef | null;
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
  const activeRailReady = canRenderActiveRail(paying, game, methods);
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
  phone,
  onDone,
}: {
  checkout: ShopCheckoutController;
  game: ShopGameRef | null;
  questBonusPercent: number | null;
  wallet: PayingWallets;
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
  const wallet = usePayingWallets();
  const checkout = useShopCheckout({
    account,
    game: request.game,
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
            <Icon name="fragment" size={20} />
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
  methods: ShopPaymentMethods | undefined,
): boolean => {
  if (!paying) return false;
  if (paying.rail === "starknet") return true;
  if (!game) return false;
  if (paying.rail === "stripe") return Boolean(methods?.stripe);
  if (paying.rail === "evm") return Boolean(methods?.evm);
  return Boolean(methods?.solana);
};

const ActiveRailStep = ({
  game,
  paying,
  methods,
  onAsking,
  onPaid,
  onCancel,
}: {
  game: ShopGameRef | null;
  paying: Paying;
  methods: ShopPaymentMethods | undefined;
  onAsking: (payment: PaymentInFlight) => () => void;
  onPaid: (payment: PaymentInFlight) => void;
  onCancel: () => void;
}) => {
  if (paying.rail === "starknet")
    return <Pay paying={paying} onAsking={onAsking} onPaid={onPaid} onCancel={onCancel} />;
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
  wallet: PayingWallets;
  methods: ShopPaymentMethods | undefined;
  purchase: number | DirectPurchaseTarget;
  onPriced: (paying: Paying) => void;
}) => {
  const [chosenMethod, setChosenMethod] = useState<CheckoutMethod | null>(null);
  const [proving, setProving] = useState(false);
  const target = typeof purchase === "number" ? undefined : purchase;
  const offered = availableMethods(methods, Boolean(wallet.realms)).filter(
    (method) => method !== "stripe" || isCardPayable(target),
  );
  const activeMethod =
    [chosenMethod, ...walletMethodsOf(wallet), offered[0]].find(
      (method): method is CheckoutMethod => method != null && offered.includes(method),
    ) ?? "starknet";
  const fragments = typeof purchase === "number" ? purchase : 0;
  const price = useMutation({
    mutationFn: (wanted: number | DirectPurchaseTarget) => identityClient.priceFragments(game, wanted),
  });

  const priceFrom = (payer: string, passkey: boolean) =>
    price.mutate(purchase, {
      onSuccess: ({ fragments: priced, cents, quote }) =>
        quote &&
        onPriced({ rail: "starknet", payer, passkey, fragments: priced, cents, quote, ...(target ? { target } : {}) }),
    });

  const pay = () => {
    const payer = payingWalletOf(activeMethod, wallet);
    if (payer) return priceFrom(payer, activeMethod === "realms");
    if (activeMethod === "starknet") return setProving(true);
    if (activeMethod !== "realms") onPriced({ rail: activeMethod, fragments, ...(target ? { target } : {}) });
  };

  const proved = (address: string) => {
    setProving(false);
    void useIdentitySessionStore.getState().refresh();
    priceFrom(address, false);
  };

  const choose = (method: CheckoutMethod) => {
    setProving(false);
    setChosenMethod(method);
  };

  const busy = price.isPending ? FRAGMENTS_PAGE_WORDS.pricing : undefined;

  return { offered, activeMethod, choose, price, busy, pay, proving, proved, stopProving: () => setProving(false) };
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
  wallet: PayingWallets;
  methods: ShopPaymentMethods | undefined;
  onPriced: (paying: Paying) => void;
  onClear: () => void;
}) => {
  const summary = purchaseSummary(0, target);
  const showcase = purchaseShowcase(0, target, questBonusPercent);
  const cents = directTargetCents(target);
  const rail = useShopRailPay({ game, wallet, methods, purchase: target, onPriced });
  const { price, pay } = rail;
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
      {rail.offered.length > 1 && !rail.proving && (
        <MethodSelector offered={rail.offered} active={rail.activeMethod} onSelect={rail.choose} />
      )}
      {price.data && !price.data.quote && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.noPrice} />}
      {refusal && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.refused[refusal]} />}
      {isDailyCap(price.error) && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.dailyCap} />}
      {price.isError && !refusal && !isDailyCap(price.error) && (
        <ServiceFailure service="season" error={price.error} retry={pay} />
      )}
      <CheckoutFoot summary={summary} rail={rail} wallet={wallet} />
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
  wallet: PayingWallets;
  methods: ShopPaymentMethods | undefined;
  onPickFragments: (fragments: number) => void;
  onPriced: (paying: Paying) => void;
}) => {
  const rail = useShopRailPay({ game, wallet, methods, purchase: fragments, onPriced });
  const { price, pay } = rail;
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
      {rail.offered.length > 1 && !rail.proving && (
        <MethodSelector offered={rail.offered} active={rail.activeMethod} onSelect={rail.choose} />
      )}
      {price.data && !price.data.quote && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.noPrice} />}
      {refusal && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.refused[refusal]} />}
      {isDailyCap(price.error) && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.dailyCap} />}
      {price.isError && !refusal && !isDailyCap(price.error) && (
        <ServiceFailure service="season" error={price.error} retry={pay} />
      )}
      <CheckoutFoot summary={purchaseSummary(fragments)} rail={rail} wallet={wallet} />
    </div>
  );
};

const MethodSelector = ({
  offered,
  active,
  onSelect,
}: {
  offered: readonly CheckoutMethod[];
  active: CheckoutMethod;
  onSelect: (method: CheckoutMethod) => void;
}) => (
  <div className="shop-rails" data-payment-rails>
    <span className="text-app-label text-app-muted">{FRAGMENTS_PAGE_WORDS.paymentMethodLabel}</span>
    <div className="shop-rails__grid">
      {offered.map((method) => (
        <button
          key={method}
          type="button"
          className="app-choice shop-rail"
          data-rail={method}
          aria-pressed={active === method}
          onClick={() => onSelect(method)}
        >
          <Icon name={METHOD_ICONS[method]} size={22} />
          <span>{CHECKOUT_METHOD_WORDS[method].name}</span>
          <span className="shop-rail__detail">{CHECKOUT_METHOD_WORDS[method].detail}</span>
        </button>
      ))}
    </div>
  </div>
);

const walletMethodsOf = (wallet: PayingWallets): CheckoutMethod[] => [
  ...(wallet.realms ? (["realms"] as const) : []),
  ...(wallet.starknet ? (["starknet"] as const) : []),
];

const payingWalletOf = (method: CheckoutMethod, wallet: PayingWallets) => {
  if (method === "realms") return wallet.realms ?? null;
  return method === "starknet" ? wallet.starknet : null;
};

const CheckoutFoot = ({
  summary,
  rail,
  wallet,
}: {
  summary: ReturnType<typeof purchaseSummary>;
  rail: ReturnType<typeof useShopRailPay>;
  wallet: PayingWallets;
}) => {
  if (rail.proving) return <StarknetWalletProof onProved={rail.proved} onCancel={rail.stopProving} />;
  const payingWallet = payingWalletOf(rail.activeMethod, wallet);
  return (
    <div className="shop-checkout">
      {payingWallet && (
        <p className="shop-wallet-connected">{FRAGMENTS_PAGE_WORDS.payFrom(shortAddress(payingWallet))}</p>
      )}
      {wallet.failed && wallet.realms === undefined && <WalletUnread onRetry={wallet.retry} />}
      <AppButton kind="primary" size="lg" icon={summary.icon} className="w-full" busy={rail.busy} onClick={rail.pay}>
        {FRAGMENTS_PAGE_WORDS.pay(summary.cents)}
      </AppButton>
    </div>
  );
};

const StarknetWalletProof = ({ onProved, onCancel }: { onProved: (address: string) => void; onCancel: () => void }) => {
  const [error, setError] = useState<string | null>(null);
  const prove = async (proof: SignInOptions) => {
    setError(null);
    try {
      onProved((await identityClient.linkWallet(proof)).address);
    } catch (cause) {
      setError(failureSentence("link", cause));
    }
  };
  return (
    <div className="shop-checkout" data-starknet-wallet-proof>
      <span className="text-app-label text-app-muted">{WALLET_WORDS.chooseWallet}</span>
      <Suspense fallback={<Loading />}>
        <WalletPicker onProof={(proof) => void prove(proof)} />
      </Suspense>
      {error && <AppNotice tone="bad" line={error} />}
      <AppButton kind="quiet" className="w-full" onClick={onCancel}>
        {FRAGMENTS_PAGE_WORDS.goBack}
      </AppButton>
    </div>
  );
};

const Pay = ({
  paying,
  onAsking,
  onPaid,
  onCancel,
}: {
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
    owner: paying.payer,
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
          payer={paying.payer}
          passkey={paying.passkey}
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
    return <ServiceFailure service="season" error={payment.error} retry={() => void payment.refetch()} />;
  const progress = payment.data?.progress;
  if (!delivered && progress)
    return (
      <AppNotice
        line={FRAGMENTS_PAGE_WORDS.confirmingBlocks(Math.min(progress.confirmations, progress.needed), progress.needed)}
      />
    );
  if (payment.data?.state === "awaiting") return <AppNotice line={VALUE_WORDS.onItsWay} />;
  if (!delivered)
    return <AppNotice line={inFlight.target ? FRAGMENTS_PAGE_WORDS.deliveringItem : FRAGMENTS_PAGE_WORDS.delivering} />;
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

const isDailyCap = (error: unknown) => error instanceof IdentityRequestError && error.code === "daily_cap";

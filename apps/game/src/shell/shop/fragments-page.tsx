import "./fragments-page.css";

import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { IdentityRequestError, type ShopPaymentMethods } from "@realms-world/identity";
import { FRAGMENT_CENTS, STORE_PRODUCTS, formatCharge, formatDollars } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  SEAL_EARN_BACK_DAYS,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_PRICE_CENTS,
} from "@bibliothecadao/eternum/game-client";

import { identityClient, useIdentitySession } from "@/hooks/context/identity-session";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { L2_LORDS } from "@/runtime/l2-rpc";
import { shopItemMeaning, shopPackMeaning, WELCOME_PACK_HERO_URL } from "@/ui/design-system/domain-icon-meaning";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import {
  packSavingsPercent,
  REPEATABLE_SHOP_PACKS,
  shopPackDetail,
  welcomePackSummary,
} from "@/ui/features/frontier/value/shop-items";
import { AppButton, AppChip, AppFigure, AppIconButton, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { CardGrid } from "@/ui/design-system/kit/hud-elements";
import { shortAddress } from "@/ui/design-system/kit/address";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { CLOSE, FRAGMENTS_PAGE_WORDS, SHOP_WORDS, TRY_AGAIN, WORDS } from "@/ui/design-system/kit/words";

import { useLayout } from "../frame/layout";
import { PageFrame } from "../frame/page-frame";
import { gameRefOf, useDirectory } from "../herald";
import { Loading } from "../loading";
import { useGiftedSealCodes } from "../play/gifted-seal-codes";
import { SealCodeCard } from "../play/seal-code-card";
import { GiftedSealCodesList, type GiftedSealCodesSurface } from "./gifted-seal-codes-list";
import { SignedInOnly } from "../profile/profile-pages";
import { linkWalletHref } from "../profile/settings-route";
import { nextOf } from "../return-path";
import { SEASON_SPENDS_FRAGMENTS, questBonusPercentOf } from "../season";
import { chooseSeason } from "../season-pick";
import { lordsOf } from "../value/ledger";
import { invalidateLordsBalance } from "../value/use-lords-balance";
import { usePayer } from "../value/use-payer";
import { WalletUnread } from "../value/wallet-unread";
import {
  availableRails,
  directTargetCents,
  followPayment,
  forgetPayment,
  purchaseSummary,
  rememberPayment,
  sentPaymentOf,
  shopRefusalOf,
  type PaymentRailKey,
  type SentPayment,
  type ShopGameRef,
} from "./fragment-payment";
import { directTargetFromSearch, type DirectPurchaseTarget } from "./fragments-route";
import { PAY_TOKEN_ICONS, payTokensForToken, quoteSplitOf, type FragmentQuote, type PayToken } from "./pay-tokens";
import { PayWith } from "./pay-with";
import { SEASON_ONE_REALM_SKINS, SeasonOneSkins } from "./season-one-skins";
import { playSound } from "@/audio/sound-cues";

const StripeCheckout = lazy(() => import("./stripe-checkout"));
const EvmCheckout = lazy(() => import("./evm-checkout"));
const SolanaCheckout = lazy(() => import("./solana-checkout"));

const PACKS = Object.values(STORE_PRODUCTS);
const DEFAULT_FRAGMENT_BUNDLE = STORE_PRODUCTS["fragments-500"].fragments;
const SEAL = nativeFragmentConstants.SEAL_FRAGMENTS;
const SEAL_DAILY_DRIP = nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS;
const POLL_MS = 3_000;

const RAIL_ICONS = {
  stripe: "fragment",
  starknet: "lords",
  evm: "brand-eth",
  solana: "brand-sol",
} as const satisfies Record<PaymentRailKey, IconMeaning>;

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

type CheckoutSelection =
  | { readonly kind: "fragments"; readonly fragments: number }
  | { readonly kind: "direct"; readonly target: DirectPurchaseTarget };

type DirectoryFailure = { error: unknown; retry: () => void };
type WalletState = {
  payer: string | null | undefined;
  failed: boolean;
  retry: () => void;
  linkWalletTo: string;
};

export const FragmentsPage = ({ spends = SEASON_SPENDS_FRAGMENTS }: { spends?: boolean } = {}) => {
  const { session } = useIdentitySession();
  if (!spends) {
    return (
      <PageFrame title={WORDS.shop}>
        <SignedInOnly fallback={(card) => card}>
          {() => <ShopClosed owner={session?.user.realmsId ?? null} />}
        </SignedInOnly>
      </PageFrame>
    );
  }
  return <OpenFragmentsPage />;
};

const ShopClosed = ({ owner }: { owner: string | null }) => (
  <div className="shop-closed" data-shop-page data-shop-closed>
    <AppPanel title={FRAGMENTS_PAGE_WORDS.closedTitle} icon="fragment">
      <div className="flex flex-col gap-4">
        <AppNotice line={FRAGMENTS_PAGE_WORDS.closedLine} />
        <SealCodeCard owner={owner} />
      </div>
    </AppPanel>
  </div>
);

const OpenFragmentsPage = () => (
  <SignedInOnly fallback={(card) => <PageFrame title={WORDS.shop}>{card}</PageFrame>}>
    {(account) => <SignedInShopPage account={account} />}
  </SignedInOnly>
);

const SignedInShopPage = ({ account }: { account: string }) => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const directory = useDirectory();
  const explicitGame = shopGameOf(search);
  const activeSeason = chooseSeason(directory.data?.games ?? [], true);
  const game = explicitGame ?? (activeSeason ? gameRefOf(activeSeason) : null);
  const waitingDirectory = explicitGame === null && directory.isPending;
  const directoryFailure: DirectoryFailure | null =
    explicitGame === null && directory.isError
      ? { error: directory.error, retry: () => void directory.refetch() }
      : null;
  const questBonusPercent = questBonusPercentOf(activeSeason);
  const webCheckout = allowsWebCheckout();
  const { payer, passkey, failed, retry } = usePayer();
  const linkWalletTo = linkWalletHref(`${pathname}${search}`);
  const wallet: WalletState = { payer, failed, retry, linkWalletTo };
  const aside = webCheckout ? <ShopHeaderAside payer={payer} onLinkWallet={() => navigate(linkWalletTo)} /> : undefined;

  return (
    <PageFrame title={WORDS.shop} aside={aside}>
      {waitingDirectory ? (
        <Loading />
      ) : (
        <ShopWorkspace
          account={account}
          game={game}
          hasExplicitGame={explicitGame !== null}
          questBonusPercent={questBonusPercent}
          directoryFailure={directoryFailure}
          wallet={wallet}
          passkey={passkey}
          next={nextOf(search)}
        />
      )}
    </PageFrame>
  );
};

const ShopHeaderAside = ({ payer, onLinkWallet }: { payer: string | null | undefined; onLinkWallet: () => void }) => {
  if (payer) {
    return (
      <AppChip tone="good">
        <Icon name="lords" size={14} />
        {shortAddress(payer)}
      </AppChip>
    );
  }
  if (payer === null) {
    return (
      <AppButton kind="secondary" icon="lords" data-shop-link-wallet onClick={onLinkWallet}>
        {FRAGMENTS_PAGE_WORDS.linkWallet}
      </AppButton>
    );
  }
  return null;
};

const initialSelectionOf = (
  webCheckout: boolean,
  hasExplicitGame: boolean,
  directTarget: DirectPurchaseTarget | null,
): CheckoutSelection | null => {
  if (!webCheckout) return null;
  if (directTarget) return { kind: "direct", target: directTarget };
  if (hasExplicitGame) return { kind: "fragments", fragments: DEFAULT_FRAGMENT_BUNDLE };
  return null;
};

const ShopWorkspace = ({
  account,
  game,
  hasExplicitGame,
  questBonusPercent,
  directoryFailure,
  wallet,
  passkey,
  next,
}: {
  account: string;
  game: ShopGameRef | null;
  hasExplicitGame: boolean;
  questBonusPercent: number | null;
  directoryFailure: DirectoryFailure | null;
  wallet: WalletState;
  passkey: boolean;
  next: string | null;
}) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { session } = useIdentitySession();
  const { search } = useLocation();
  const phone = useLayout() === "phone";
  const webCheckout = allowsWebCheckout();
  const initialDirectTarget = webCheckout ? directTargetFromSearch(search) : null;
  const [selection, setSelection] = useState<CheckoutSelection | null>(() =>
    initialSelectionOf(webCheckout, hasExplicitGame, initialDirectTarget),
  );
  const [paying, setPaying] = useState<Paying | null>(null);
  const [sent, setSent] = useState<SentPayment | null>(() => sentPaymentOf(account));
  const [sentSettled, setSentSettled] = useState(false);
  const [deliveryDismissed, setDeliveryDismissed] = useState(false);
  const methodsQuery = useQuery({
    queryKey: ["shopPaymentMethods"],
    queryFn: () => identityClient.shopPaymentMethods(),
    enabled: webCheckout,
    retry: false,
  });
  const methods = methodsQuery.data;
  const owner = session?.user.realmsId ?? null;
  const canBuyNow = webCheckout && game !== null;
  const offSeason = !directoryFailure && game === null;
  const activeRailReady = canRenderActiveRail(paying, game, wallet.payer ?? null, methods);
  const drawerVisible =
    webCheckout && (sent !== null ? !deliveryDismissed : activeRailReady || (selection !== null && game !== null));
  const canCloseDrawer = !activeRailReady;

  const closeDrawer = useCallback(() => {
    if (!canCloseDrawer) return;
    setSelection(null);
    if (sent !== null) {
      if (sentSettled) {
        setSent(null);
        setSentSettled(false);
        setDeliveryDismissed(false);
      } else {
        setDeliveryDismissed(true);
      }
    }
  }, [canCloseDrawer, sent, sentSettled]);

  useEffect(() => {
    if (!drawerVisible || !canCloseDrawer) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeDrawer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerVisible, canCloseDrawer, closeDrawer]);

  if (!webCheckout) {
    return (
      <div className="shop-gallery shop-gallery--store" data-shop-page data-store-shell>
        <ShopGallery
          owner={owner}
          questBonusPercent={questBonusPercent}
          showBuyAction={false}
          canBuyNow={false}
          onBuyDirect={() => undefined}
          onBuyFragments={() => undefined}
        />
        <AppNotice line={FRAGMENTS_PAGE_WORDS.webCheckoutOnly} />
      </div>
    );
  }

  const openDirect = (target: DirectPurchaseTarget) => {
    if (sent !== null && !sentSettled) {
      setDeliveryDismissed(false);
      return;
    }
    if (!canBuyNow) return;
    setSent(null);
    setSentSettled(false);
    setDeliveryDismissed(false);
    setPaying(null);
    setSelection({ kind: "direct", target });
  };

  const openFragments = (fragments: number) => {
    if (sent !== null && !sentSettled) {
      setDeliveryDismissed(false);
      return;
    }
    if (!canBuyNow) return;
    setSent(null);
    setSentSettled(false);
    setDeliveryDismissed(false);
    setPaying(null);
    setSelection({ kind: "fragments", fragments });
  };

  const recordPayment = (payment: SentPayment) => {
    rememberPayment(account, payment);
    void invalidateLordsBalance(queryClient);
    setPaying(null);
    setSelection(null);
    setSentSettled(false);
    setDeliveryDismissed(false);
    setSent(payment);
  };

  const resetAfterDelivery = () => {
    forgetPayment(account);
    setSentSettled(false);
    setDeliveryDismissed(false);
    setSent(null);
    setPaying(null);
    setSelection(null);
  };

  const settlePayment = () => {
    forgetPayment(account);
    setSentSettled(true);
    void invalidateLordsBalance(queryClient);
  };

  return (
    <div className="shop-gallery" data-shop-page data-shop-layout="option-b">
      {directoryFailure && (
        <ServiceFailure service="season" error={directoryFailure.error} retry={directoryFailure.retry} />
      )}
      {offSeason && (
        <div className="shop-offseason-banner" data-shop-offseason>
          <AppNotice line={FRAGMENTS_PAGE_WORDS.noLiveSeason} />
          {phone && wallet.payer === null && (
            <AppButton
              kind="secondary"
              icon="lords"
              className="w-full"
              data-shop-link-wallet
              onClick={() => navigate(wallet.linkWalletTo)}
            >
              {FRAGMENTS_PAGE_WORDS.linkWallet}
            </AppButton>
          )}
        </div>
      )}
      <ShopGallery
        owner={owner}
        questBonusPercent={questBonusPercent}
        showBuyAction
        canBuyNow={canBuyNow}
        onBuyDirect={openDirect}
        onBuyFragments={openFragments}
      />
      {drawerVisible && (
        <CheckoutDrawer phone={phone} canClose={canCloseDrawer} onClose={closeDrawer}>
          {sent ? (
            <Delivery sent={sent} next={next} onSettled={settlePayment} onAgain={resetAfterDelivery} />
          ) : activeRailReady && paying ? (
            <ActiveRailStep
              game={game}
              paying={paying}
              payer={wallet.payer ?? null}
              passkey={passkey}
              methods={methods}
              onPaid={recordPayment}
              onCancel={() => setPaying(null)}
            />
          ) : selection && game ? (
            selection.kind === "direct" ? (
              <DirectCheckout
                key={selection.target.kind === "seal" ? "seal" : selection.target.packId}
                game={game}
                target={selection.target}
                wallet={wallet}
                methods={methods}
                onPriced={setPaying}
                onClear={() => setSelection({ kind: "fragments", fragments: DEFAULT_FRAGMENT_BUNDLE })}
              />
            ) : (
              <FragmentBundleCheckout
                game={game}
                fragments={selection.fragments}
                wallet={wallet}
                methods={methods}
                onPickFragments={(fragments) => setSelection({ kind: "fragments", fragments })}
                onPriced={setPaying}
              />
            )
          ) : null}
        </CheckoutDrawer>
      )}
    </div>
  );
};

const CheckoutDrawer = ({
  phone,
  canClose,
  onClose,
  children,
}: {
  phone: boolean;
  canClose: boolean;
  onClose: () => void;
  children: ReactNode;
}) => (
  <div
    className={phone ? "shop-drawer-scrim shop-drawer-scrim--sheet" : "shop-drawer-scrim"}
    data-shop-drawer-scrim
    onClick={(event) => {
      if (canClose && event.target === event.currentTarget) onClose();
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
        {canClose && <AppIconButton icon="close" label={CLOSE} onClick={onClose} />}
      </div>
      <div className="shop-drawer__body">{children}</div>
    </div>
  </div>
);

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
  if (paying.rail === "evm") return Boolean(methods?.evm);
  return Boolean(methods?.solana);
};

const ActiveRailStep = ({
  game,
  paying,
  payer,
  passkey,
  methods,
  onPaid,
  onCancel,
}: {
  game: ShopGameRef | null;
  paying: Paying;
  payer: string | null;
  passkey: boolean;
  methods: ShopPaymentMethods | undefined;
  onPaid: (payment: SentPayment) => void;
  onCancel: () => void;
}) => {
  if (paying.rail === "starknet" && payer) {
    return (
      <Pay
        payer={payer}
        passkey={passkey}
        paying={paying}
        onCancel={onCancel}
        onSent={(hash) =>
          onPaid({
            quoteId: paying.quote.id,
            hash,
            fragments: paying.fragments,
            ...(paying.target ? { target: paying.target } : {}),
            rail: "starknet",
          })
        }
      />
    );
  }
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

const APP_GIFT_SURFACE: GiftedSealCodesSurface = {
  kind: "app",
  heading: (title) => <h3 className="shop-uses__title">{title}</h3>,
  chip: (tone, text) => <AppChip tone={tone}>{text}</AppChip>,
  action: (kind, label, onClick) => (
    <AppButton kind={kind} onClick={onClick}>
      {label}
    </AppButton>
  ),
  notice: (line) => <AppNotice tone="bad" line={line} />,
};

const ShopGallery = ({
  owner,
  questBonusPercent,
  showBuyAction,
  canBuyNow,
  onBuyDirect,
  onBuyFragments,
}: {
  owner: string | null;
  questBonusPercent: number | null;
  showBuyAction: boolean;
  canBuyNow: boolean;
  onBuyDirect: (target: DirectPurchaseTarget) => void;
  onBuyFragments: (fragments: number) => void;
}) => {
  const giftsQuery = useGiftedSealCodes(owner);
  const gifts = giftsQuery.data?.gifts ?? [];
  return (
    <div className="shop-spend" data-shop-spend>
      <div className="shop-hero-row">
        <SealShowcase
          questBonusPercent={questBonusPercent}
          showBuyAction={showBuyAction}
          canBuyNow={canBuyNow}
          onDirectBuy={() => onBuyDirect({ kind: "seal" })}
        />
        <WelcomePackShowcase
          questBonusPercent={questBonusPercent}
          showBuyAction={showBuyAction}
          canBuyNow={canBuyNow}
          onDirectBuy={() => onBuyDirect({ kind: "pack", packId: "Welcome" })}
        />
      </div>

      <AppPanel
        title={SHOP_WORDS.packsHeading}
        icon={shopPackMeaning("Expedition")}
        cue={<AppChip>{SHOP_WORDS.cashOnly}</AppChip>}
      >
        <div className="shop-catalog-body" data-app-shop-catalog>
          <CardGrid className="shop-packs-grid" data-app-shop-packs>
            {REPEATABLE_SHOP_PACKS.map((packId) => {
              const cents = SHOP_PACK_PRICE_CENTS[packId];
              const savings = packSavingsPercent(packId);
              return (
                <li key={packId} className="shop-pack-card" data-app-shop-pack={packId}>
                  <div className="shop-pack-card__top">
                    <span className="shop-pack-card__icon" aria-hidden="true">
                      <Icon name={shopPackMeaning(packId)} size={52} />
                    </span>
                    {savings !== null && <AppChip tone="good">{SHOP_WORDS.saveBadge(savings)}</AppChip>}
                  </div>
                  <span className="shop-pack-card__meta">
                    <span className="shop-pack-card__title">{SHOP_WORDS.packs[packId]}</span>
                    <span className="text-app-label text-app-muted">{shopPackDetail(packId)}</span>
                  </span>
                  <span className="shop-pack-card__actions">
                    {showBuyAction ? (
                      <AppButton
                        kind="secondary"
                        className="shop-pack-card__buy"
                        disabled={!canBuyNow}
                        data-direct-buy={`pack:${packId}`}
                        onClick={() => onBuyDirect({ kind: "pack", packId })}
                      >
                        {FRAGMENTS_PAGE_WORDS.buyDirect(cents)}
                      </AppButton>
                    ) : (
                      <span className="shop-seal-hero__cost">{formatDollars(cents)}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </CardGrid>
        </div>
      </AppPanel>

      {showBuyAction && (
        <AppPanel
          title={FRAGMENTS_PAGE_WORDS.buyTab}
          icon="fragment"
          cue={<AppChip>{FRAGMENTS_PAGE_WORDS.unitPrice(FRAGMENT_CENTS)}</AppChip>}
        >
          <CardGrid as="div" className="shop-fragments-grid" data-fragment-packs>
            {PACKS.map((pack) => (
              <div key={pack.fragments} className="shop-fragment-card" data-fragment-bundle={pack.fragments}>
                <span className="shop-fragment-card__art" aria-hidden="true">
                  <Icon name="fragment" size={56} />
                </span>
                <div className="shop-fragment-card__meta">
                  <span className="shop-fragment-card__title">{FRAGMENTS_PAGE_WORDS.pack(pack.fragments)}</span>
                </div>
                <AppButton
                  kind="secondary"
                  className="shop-fragment-card__buy"
                  disabled={!canBuyNow}
                  data-buy-fragments={pack.fragments}
                  onClick={() => onBuyFragments(pack.fragments)}
                >
                  {FRAGMENTS_PAGE_WORDS.buyDirect(pack.cents)}
                </AppButton>
              </div>
            ))}
          </CardGrid>
        </AppPanel>
      )}

      <div className="shop-footer-band">
        <AppPanel
          title={FRAGMENTS_PAGE_WORDS.inGameUsesTitle}
          icon="fragment"
          cue={<AppChip>{SHOP_WORDS.fragmentsOnly}</AppChip>}
        >
          <CardGrid className="shop-singles-grid" data-app-shop-singles>
            {SHOP_ITEM_KINDS.map((kind) => (
              <li key={kind} className="shop-single-card" data-app-shop-item={kind}>
                <Icon name={shopItemMeaning(kind)} size={28} />
                <span>{FRAGMENTS_PAGE_WORDS.inGameItem(kind, SHOP_ITEM_PRICE[kind])}</span>
              </li>
            ))}
          </CardGrid>
        </AppPanel>
        <div className="shop-code-column">
          <SealCodeCard owner={owner} embedded />
          {gifts.length > 0 && <GiftedSealCodesList gifts={gifts} surface={APP_GIFT_SURFACE} />}
        </div>
      </div>
    </div>
  );
};

const WelcomePackShowcase = ({
  questBonusPercent,
  showBuyAction,
  canBuyNow,
  onDirectBuy,
}: {
  questBonusPercent: number | null;
  showBuyAction: boolean;
  canBuyNow: boolean;
  onDirectBuy: () => void;
}) => {
  const cents = SHOP_PACK_PRICE_CENTS.Welcome;
  return (
    <div className="shop-welcome-hero" data-app-welcome-pack>
      <div className="shop-welcome-hero__media">
        <img src={WELCOME_PACK_HERO_URL} alt="" className="shop-welcome-hero__art" />
      </div>
      <div className="shop-welcome-hero__body">
        <div className="shop-welcome-hero__head">
          <div className="shop-welcome-hero__title">
            <Icon name={shopPackMeaning("Welcome")} size={30} />
            <h3 className="shop-seal-hero__title">{SHOP_WORDS.packs.Welcome}</h3>
            <AppChip tone="gold">{SHOP_WORDS.welcomeOnceBadge}</AppChip>
            <AppChip>{SHOP_WORDS.cashOnly}</AppChip>
          </div>
          <span className="shop-seal-hero__cost">{formatDollars(cents)}</span>
        </div>
        <p className="text-app-label text-app-muted">{welcomePackSummary(questBonusPercent)}</p>
        {showBuyAction && (
          <div className="shop-card-action">
            <AppButton
              kind="primary"
              icon={shopPackMeaning("Welcome")}
              className="w-full"
              disabled={!canBuyNow}
              data-direct-buy="pack:Welcome"
              onClick={onDirectBuy}
            >
              {FRAGMENTS_PAGE_WORDS.buyDirect(cents)}
            </AppButton>
          </div>
        )}
      </div>
    </div>
  );
};

const SealShowcase = ({
  questBonusPercent,
  showBuyAction,
  canBuyNow,
  onDirectBuy,
}: {
  questBonusPercent: number | null;
  showBuyAction: boolean;
  canBuyNow: boolean;
  onDirectBuy: () => void;
}) => {
  const cents = SEAL_PRICE_CENTS;
  return (
    <div className="shop-seal-hero" data-app-seal-card>
      <div className="shop-seal-hero__top">
        <span className="shop-seal-hero__icon" aria-hidden="true">
          <Icon name="final-seal" size={72} />
        </span>
        <div className="shop-seal-hero__meta">
          <div className="shop-seal-hero__head">
            <div className="shop-seal-hero__title-row">
              <h3 className="shop-seal-hero__title">{FRAGMENTS_PAGE_WORDS.sealCardTitle}</h3>
              <AppChip tone="gold">{SHOP_WORDS.founderBadge}</AppChip>
            </div>
            <span className="shop-seal-hero__cost">
              <Icon name="fragment" size={16} />
              {formatCharge(SEAL)}
              <span className="text-app-muted">· {formatDollars(cents)}</span>
            </span>
          </div>
          <span className="text-app-label text-app-muted">{SHOP_WORDS.passFor}</span>
        </div>
      </div>
      <ul className="shop-seal-perks">
        {questBonusPercent !== null && questBonusPercent > 0 && (
          <li className="shop-seal-perks__item shop-seal-perks__item--bonus">
            {SHOP_WORDS.questBonus(questBonusPercent)}
          </li>
        )}
        <li className="shop-seal-perks__item shop-seal-perks__item--bonus">
          {SHOP_WORDS.sealDailyDrip(SEAL_DAILY_DRIP)}
        </li>
        <li className="shop-seal-perks__item">{SHOP_WORDS.sealPaysNext(SEAL_EARN_BACK_DAYS)}</li>
        <li className="shop-seal-perks__item">{SHOP_WORDS.skinsIncluded(SEASON_ONE_REALM_SKINS.length)}</li>
      </ul>
      <SeasonOneSkins surface="app" />
      <p className="text-app-label text-app-muted">
        {canBuyNow ? SHOP_WORDS.directCheckoutNote : FRAGMENTS_PAGE_WORDS.sealInGameNote}
      </p>
      {showBuyAction && (
        <div className="shop-card-action">
          <AppButton
            kind="primary"
            icon="final-seal"
            className="w-full"
            disabled={!canBuyNow}
            data-direct-buy="seal"
            onClick={onDirectBuy}
          >
            {FRAGMENTS_PAGE_WORDS.buyDirect(cents)}
          </AppButton>
        </div>
      )}
    </div>
  );
};

const useShopRailPay = ({
  game,
  wallet,
  methods,
  purchase,
  onPriced,
}: {
  game: ShopGameRef;
  wallet: WalletState;
  methods: ShopPaymentMethods | undefined;
  purchase: number | DirectPurchaseTarget;
  onPriced: (paying: Paying) => void;
}) => {
  const navigate = useNavigate();
  const [waitingWallet, setWaitingWallet] = useState(false);
  const [chosenRail, setChosenRail] = useState<PaymentRailKey | null>(null);
  const rails = availableRails(methods);
  const activeRail: PaymentRailKey = chosenRail && rails.includes(chosenRail) ? chosenRail : (rails[0] ?? "starknet");
  const target = typeof purchase === "number" ? undefined : purchase;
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
  target,
  wallet,
  methods,
  onPriced,
  onClear,
}: {
  game: ShopGameRef;
  target: DirectPurchaseTarget;
  wallet: WalletState;
  methods: ShopPaymentMethods | undefined;
  onPriced: (paying: Paying) => void;
  onClear: () => void;
}) => {
  const tokens = payTokensForToken(L2_LORDS);
  const summary = purchaseSummary(0, target);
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
      <div className="shop-direct-item">
        <Icon name={summary.icon} size={48} />
        <div className="shop-direct-item__meta">
          <span className="shop-pack__title">{summary.label}</span>
          <span className="text-app-label text-app-muted">{SHOP_WORDS.directCheckoutNote}</span>
        </div>
        <span className="shop-pack__price">{formatDollars(cents)}</span>
      </div>
      {rails.length > 1 && <RailSelector rails={rails} active={activeRail} onSelect={setChosenRail} />}
      {price.data && !price.data.quote && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.noPrice} />}
      {refusal && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.refused[refusal]} />}
      {isDailyCap(price.error) && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.dailyCap} />}
      {price.isError && !refusal && !isDailyCap(price.error) && (
        <ServiceFailure service="season" error={price.error} retry={pay} />
      )}
      <CheckoutFoot summary={summary} activeRail={activeRail} tokens={tokens} wallet={wallet} busy={busy} onPay={pay} />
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
  wallet: WalletState;
  methods: ShopPaymentMethods | undefined;
  onPickFragments: (fragments: number) => void;
  onPriced: (paying: Paying) => void;
}) => {
  const tokens = payTokensForToken(L2_LORDS);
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
        <ServiceFailure service="season" error={price.error} retry={pay} />
      )}
      <CheckoutFoot
        summary={purchaseSummary(fragments)}
        activeRail={activeRail}
        tokens={tokens}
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
          <Icon name={RAIL_ICONS[rail]} size={18} />
          <span>{FRAGMENTS_PAGE_WORDS.rails[rail]}</span>
        </button>
      ))}
    </div>
  </div>
);

const CheckoutFoot = ({
  summary,
  activeRail,
  tokens,
  wallet,
  busy,
  onPay,
}: {
  summary: ReturnType<typeof purchaseSummary>;
  activeRail: PaymentRailKey;
  tokens: readonly PayToken[];
  wallet: WalletState;
  busy?: string;
  onPay: () => void;
}) => {
  const starknet = activeRail === "starknet";
  return (
    <div className="shop-checkout">
      <div className="shop-checkout__summary">
        <span className="text-app-label text-app-muted">{FRAGMENTS_PAGE_WORDS.selectedLabel}</span>
        <span className="shop-checkout__total">
          <span>{summary.label}</span>
          <span className="shop-checkout__dollars">{FRAGMENTS_PAGE_WORDS.price(summary.cents)}</span>
        </span>
      </div>
      {starknet && (
        <div className="shop-methods">
          <span className="shop-methods__icons" aria-hidden="true">
            {tokens.map(({ key }) => (
              <Icon key={key} name={PAY_TOKEN_ICONS[key]} size={18} />
            ))}
          </span>
          <span>{FRAGMENTS_PAGE_WORDS.payWithTokens(tokens.map(({ symbol }) => symbol))}</span>
        </div>
      )}
      {starknet && wallet.payer && (
        <p className="shop-wallet-connected">{FRAGMENTS_PAGE_WORDS.payFrom(shortAddress(wallet.payer))}</p>
      )}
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

const Pay = ({
  payer,
  passkey,
  paying,
  onSent,
  onCancel,
}: {
  payer: string;
  passkey: boolean;
  paying: Extract<Paying, { rail: "starknet" }>;
  onSent: (hash: string) => void;
  onCancel: () => void;
}) => {
  const [sending, setSending] = useState(false);
  const split = quoteSplitOf(paying.quote);
  const summary = purchaseSummary(paying.fragments, paying.target);
  const label =
    split.veLordsWei > 0n
      ? FRAGMENTS_PAGE_WORDS.veLordsSplit(lordsOf(split.treasuryWei), lordsOf(split.veLordsWei))
      : FRAGMENTS_PAGE_WORDS.treasuryReceives(lordsOf(split.treasuryWei));
  return (
    <AppPanel icon={summary.icon} title={summary.label}>
      <div className="flex flex-col gap-3" data-fragment-quote={paying.quote.id}>
        <AppFigure tone="gold" value={FRAGMENTS_PAGE_WORDS.price(paying.cents)} label={label} />
        <PayWith
          payer={payer}
          passkey={passkey}
          quote={paying.quote}
          cents={paying.cents}
          onSent={onSent}
          onSendingChange={setSending}
        />
        <AppButton kind="quiet" disabled={sending} onClick={onCancel}>
          {FRAGMENTS_PAGE_WORDS.cancelCheckout}
        </AppButton>
      </div>
    </AppPanel>
  );
};

const Delivery = ({
  sent,
  next,
  onSettled,
  onAgain,
}: {
  sent: SentPayment;
  next: string | null;
  onSettled: () => void;
  onAgain: () => void;
}) => {
  const navigate = useNavigate();
  const payment = useQuery({
    queryKey: ["fragmentPayment", sent.rail ?? "starknet", sent.hash],
    queryFn: () => followPayment(sent),
    refetchInterval: (query) => (query.state.data?.state === "delivering" ? POLL_MS : false),
    retry: false,
  });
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
  if (!delivered)
    return <AppNotice line={sent.target ? FRAGMENTS_PAGE_WORDS.deliveringItem : FRAGMENTS_PAGE_WORDS.delivering} />;
  const summary = purchaseSummary(sent.fragments, sent.target);
  const deliveredLine =
    sent.target?.kind === "seal"
      ? FRAGMENTS_PAGE_WORDS.deliveredSeal
      : sent.target?.kind === "pack"
        ? FRAGMENTS_PAGE_WORDS.deliveredPack(sent.target.packId)
        : FRAGMENTS_PAGE_WORDS.delivered(sent.fragments);
  return (
    <div className="flex flex-col gap-3" data-fragments-delivered={sent.target ? sent.target.kind : sent.fragments}>
      <AppNotice tone="good" icon={summary.icon} line={deliveredLine} />
      <AppButton kind="primary" size="lg" icon={summary.icon} onClick={() => (next ? navigate(next) : onAgain())}>
        {FRAGMENTS_PAGE_WORDS.backToShop}
      </AppButton>
    </div>
  );
};

const shopGameOf = (search: string): ShopGameRef | null => {
  const params = new URLSearchParams(search);
  const chainId = params.get("chain");
  const gameId = Number(params.get("game"));
  return chainId && Number.isSafeInteger(gameId) && gameId > 0 ? { chainId, gameId } : null;
};

const isDailyCap = (error: unknown) => error instanceof IdentityRequestError && error.code === "daily_cap";

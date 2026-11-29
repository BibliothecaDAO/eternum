import "./fragments-page.css";

import { lazy, Suspense, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { IdentityRequestError, type ShopPaymentMethods } from "@realms-world/identity";
import { FRAGMENT_CENTS, MIN_FRAGMENTS, STORE_PRODUCTS, formatCharge, formatDollars } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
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
import {
  AppButton,
  AppChip,
  AppField,
  AppFigure,
  AppNotice,
  AppPanel,
  AppTabs,
} from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { FRAGMENTS_PAGE_WORDS, SHOP_WORDS, TRY_AGAIN, WORDS } from "@/ui/design-system/kit/words";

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

const StripeCheckout = lazy(() => import("./stripe-checkout"));
const EvmCheckout = lazy(() => import("./evm-checkout"));
const SolanaCheckout = lazy(() => import("./solana-checkout"));

const PACKS = Object.values(STORE_PRODUCTS);
const SEAL = nativeFragmentConstants.SEAL_FRAGMENTS;
const SEAL_DAILY_DRIP = nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS;
const POLL_MS = 3_000;

const RAIL_ICONS = {
  stripe: "fragment",
  starknet: "lords",
  evm: "brand-eth",
  solana: "brand-usdc",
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
type ShopZone = "spend" | "buy";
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

const OpenFragmentsPage = () => {
  const { search } = useLocation();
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
  return (
    <PageFrame title={WORDS.shop}>
      <SignedInOnly fallback={(card) => card}>
        {(account) =>
          waitingDirectory ? (
            <Loading />
          ) : (
            <ShopWorkspace
              account={account}
              game={game}
              hasExplicitGame={explicitGame !== null}
              questBonusPercent={questBonusPercent}
              directoryFailure={directoryFailure}
              next={nextOf(search)}
            />
          )
        }
      </SignedInOnly>
    </PageFrame>
  );
};

const ShopWorkspace = ({
  account,
  game,
  hasExplicitGame,
  questBonusPercent,
  directoryFailure,
  next,
}: {
  account: string;
  game: ShopGameRef | null;
  hasExplicitGame: boolean;
  questBonusPercent: number | null;
  directoryFailure: DirectoryFailure | null;
  next: string | null;
}) => {
  const queryClient = useQueryClient();
  const { session } = useIdentitySession();
  const { pathname, search } = useLocation();
  const phone = useLayout() === "phone";
  const webCheckout = allowsWebCheckout();
  const initialDirectTarget = webCheckout ? directTargetFromSearch(search) : null;
  const [directTarget, setDirectTarget] = useState<DirectPurchaseTarget | null>(initialDirectTarget);
  const [zone, setZone] = useState<ShopZone>(
    webCheckout && (hasExplicitGame || initialDirectTarget !== null) ? "buy" : "spend",
  );
  const { payer, passkey, failed, retry } = usePayer();
  const [paying, setPaying] = useState<Paying | null>(null);
  const [sent, setSent] = useState<SentPayment | null>(() => sentPaymentOf(account));
  const methodsQuery = useQuery({
    queryKey: ["shopPaymentMethods"],
    queryFn: () => identityClient.shopPaymentMethods(),
    enabled: webCheckout,
    retry: false,
  });
  const methods = methodsQuery.data;
  const selectDirectTarget = (target: DirectPurchaseTarget) => {
    setDirectTarget(target);
    if (phone) setZone("buy");
  };
  const spendSection = (
    <SpendZone
      owner={session?.user.realmsId ?? null}
      questBonusPercent={questBonusPercent}
      canDirectBuy={webCheckout && game !== null}
      onSelectDirect={selectDirectTarget}
    />
  );

  if (!webCheckout) {
    return (
      <div className="shop-closed" data-shop-page data-store-shell>
        {spendSection}
        <AppNotice line={FRAGMENTS_PAGE_WORDS.webCheckoutOnly} />
      </div>
    );
  }

  if (sent) {
    const again = () => {
      forgetPayment(account);
      setSent(null);
      setPaying(null);
      setDirectTarget(null);
    };
    const onSettled = () => {
      forgetPayment(account);
      void invalidateLordsBalance(queryClient);
    };
    return <Delivery sent={sent} next={next} onSettled={onSettled} onAgain={again} />;
  }

  if (paying) {
    const recordPayment = (payment: SentPayment) => {
      rememberPayment(account, payment);
      void invalidateLordsBalance(queryClient);
      setSent(payment);
    };
    if (paying.rail === "starknet" && payer) {
      return (
        <Pay
          payer={payer}
          passkey={passkey}
          paying={paying}
          onSent={(hash) =>
            recordPayment({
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
            onPaid={recordPayment}
            onCancel={() => setPaying(null)}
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
            fragments={paying.fragments}
            target={paying.target}
            onPaid={recordPayment}
            onCancel={() => setPaying(null)}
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
            fragments={paying.fragments}
            target={paying.target}
            onPaid={recordPayment}
            onCancel={() => setPaying(null)}
          />
        </Suspense>
      );
    }
  }

  const wallet: WalletState = { payer, failed, retry, linkWalletTo: linkWalletHref(`${pathname}${search}`) };
  const directSummary = directTarget ? purchaseSummary(0, directTarget) : null;
  const buySection = (
    <AppPanel
      title={directSummary ? FRAGMENTS_PAGE_WORDS.directCheckoutHeading : FRAGMENTS_PAGE_WORDS.buyTab}
      icon={directSummary ? directSummary.icon : "fragment"}
      cue={
        directSummary ? (
          <AppChip tone="gold">{FRAGMENTS_PAGE_WORDS.price(directSummary.cents)}</AppChip>
        ) : (
          <AppChip>{FRAGMENTS_PAGE_WORDS.unitPrice(FRAGMENT_CENTS)}</AppChip>
        )
      }
    >
      {directoryFailure ? (
        <ServiceFailure service="season" error={directoryFailure.error} retry={directoryFailure.retry} />
      ) : game === null ? (
        <p className="text-app-body text-app-muted">{FRAGMENTS_PAGE_WORDS.noLiveSeason}</p>
      ) : directTarget ? (
        <DirectCheckout
          key={directTarget.kind === "seal" ? "seal" : directTarget.packId}
          game={game}
          target={directTarget}
          wallet={wallet}
          methods={methods}
          onPriced={setPaying}
          onClear={() => setDirectTarget(null)}
        />
      ) : (
        <Choose game={game} wallet={wallet} methods={methods} onPriced={setPaying} />
      )}
    </AppPanel>
  );
  if (phone) {
    return (
      <div className="shop-phone" data-shop-page>
        <AppTabs
          label={WORDS.shop}
          value={zone}
          onChange={setZone}
          tabs={[
            { key: "spend", label: FRAGMENTS_PAGE_WORDS.passTab },
            { key: "buy", label: FRAGMENTS_PAGE_WORDS.buyTab },
          ]}
        >
          <div className="pt-4">{zone === "buy" ? buySection : spendSection}</div>
        </AppTabs>
      </div>
    );
  }
  return (
    <div className="shop-hub" data-shop-page>
      <div className="flex min-w-0 flex-col gap-5">{spendSection}</div>
      <div className="flex min-w-0 flex-col gap-5">{buySection}</div>
    </div>
  );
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

const SpendZone = ({
  owner,
  questBonusPercent,
  canDirectBuy,
  onSelectDirect,
}: {
  owner: string | null;
  questBonusPercent: number | null;
  canDirectBuy: boolean;
  onSelectDirect: (target: DirectPurchaseTarget) => void;
}) => {
  const giftsQuery = useGiftedSealCodes(owner);
  const gifts = giftsQuery.data?.gifts ?? [];
  return (
    <AppPanel
      title={FRAGMENTS_PAGE_WORDS.passTab}
      icon="final-seal"
      cue={<AppChip tone="gold">{FRAGMENTS_PAGE_WORDS.passBadge}</AppChip>}
    >
      <div className="shop-spend" data-shop-spend>
        <WelcomePackShowcase
          questBonusPercent={questBonusPercent}
          canDirectBuy={canDirectBuy}
          onDirectBuy={() => onSelectDirect({ kind: "pack", packId: "Welcome" })}
        />
        <SealShowcase
          questBonusPercent={questBonusPercent}
          canDirectBuy={canDirectBuy}
          onDirectBuy={() => onSelectDirect({ kind: "seal" })}
        />
        <SealCodeCard owner={owner} embedded />
        {gifts.length > 0 && <GiftedSealCodesList gifts={gifts} surface={APP_GIFT_SURFACE} />}
        <FragmentUses canDirectBuy={canDirectBuy} onSelectPack={(packId) => onSelectDirect({ kind: "pack", packId })} />
      </div>
    </AppPanel>
  );
};

const WelcomePackShowcase = ({
  questBonusPercent,
  canDirectBuy,
  onDirectBuy,
}: {
  questBonusPercent: number | null;
  canDirectBuy: boolean;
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
        {canDirectBuy && (
          <AppButton
            kind="primary"
            icon={shopPackMeaning("Welcome")}
            data-direct-buy="pack:Welcome"
            onClick={onDirectBuy}
          >
            {FRAGMENTS_PAGE_WORDS.buyDirect(cents)}
          </AppButton>
        )}
      </div>
    </div>
  );
};

const SealShowcase = ({
  questBonusPercent,
  canDirectBuy,
  onDirectBuy,
}: {
  questBonusPercent: number | null;
  canDirectBuy: boolean;
  onDirectBuy: () => void;
}) => {
  const cents = SEAL_PRICE_CENTS;
  return (
    <div className="shop-seal-hero" data-app-seal-card>
      <div className="shop-seal-hero__top">
        <span className="shop-seal-hero__icon" aria-hidden="true">
          <Icon name="final-seal" size={68} />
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
        <li className="shop-seal-perks__item">{SHOP_WORDS.sealPaysNext}</li>
        <li className="shop-seal-perks__item">{SHOP_WORDS.skinsIncluded(SEASON_ONE_REALM_SKINS.length)}</li>
      </ul>
      <SeasonOneSkins surface="app" />
      <p className="text-app-label text-app-muted">
        {canDirectBuy ? SHOP_WORDS.directCheckoutNote : FRAGMENTS_PAGE_WORDS.sealInGameNote}
      </p>
      {canDirectBuy && (
        <AppButton kind="primary" icon="final-seal" data-direct-buy="seal" onClick={onDirectBuy}>
          {FRAGMENTS_PAGE_WORDS.buyDirect(cents)}
        </AppButton>
      )}
    </div>
  );
};

const FragmentUses = ({
  canDirectBuy,
  onSelectPack,
}: {
  canDirectBuy: boolean;
  onSelectPack: (packId: Exclude<(typeof REPEATABLE_SHOP_PACKS)[number], never>) => void;
}) => (
  <div className="shop-uses" data-app-shop-catalog>
    <div className="shop-uses__head">
      <h3 className="shop-uses__title">{FRAGMENTS_PAGE_WORDS.inGameUsesTitle}</h3>
      <AppChip>{SHOP_WORDS.fragmentsOnly}</AppChip>
    </div>
    <ul className="shop-uses__list" data-app-shop-singles>
      {SHOP_ITEM_KINDS.map((kind) => (
        <li key={kind} className="shop-uses__item" data-app-shop-item={kind}>
          <Icon name={shopItemMeaning(kind)} size={24} />
          <span>{FRAGMENTS_PAGE_WORDS.inGameItem(kind, SHOP_ITEM_PRICE[kind])}</span>
        </li>
      ))}
    </ul>
    <div className="shop-uses__head">
      <h3 className="shop-uses__title">{SHOP_WORDS.packsHeading}</h3>
      <AppChip>{SHOP_WORDS.cashOnly}</AppChip>
    </div>
    <ul className="shop-uses__list" data-app-shop-packs>
      {REPEATABLE_SHOP_PACKS.map((packId) => {
        const cents = SHOP_PACK_PRICE_CENTS[packId];
        const savings = packSavingsPercent(packId);
        return (
          <li key={packId} className="shop-uses__item shop-uses__pack" data-app-shop-pack={packId}>
            <Icon name={shopPackMeaning(packId)} size={28} />
            <span className="shop-uses__pack-meta">
              <span className="shop-uses__pack-title">
                <span>{SHOP_WORDS.packs[packId]}</span>
                {savings !== null && <AppChip tone="good">{SHOP_WORDS.saveBadge(savings)}</AppChip>}
              </span>
              <span className="text-app-label text-app-muted">{shopPackDetail(packId)}</span>
            </span>
            <span className="shop-uses__pack-actions">
              {canDirectBuy ? (
                <AppButton kind="secondary" data-direct-buy={`pack:${packId}`} onClick={() => onSelectPack(packId)}>
                  {formatDollars(cents)}
                </AppButton>
              ) : (
                <span className="shop-seal-hero__cost">{formatDollars(cents)}</span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  </div>
);

const useShopRailPay = ({
  game,
  wallet,
  methods,
  purchase,
  canPay,
  onPriced,
}: {
  game: ShopGameRef;
  wallet: WalletState;
  methods: ShopPaymentMethods | undefined;
  purchase: number | DirectPurchaseTarget;
  canPay: boolean;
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
      if (canPay) {
        requestPrice(purchase, {
          onSuccess: ({ fragments: priced, cents, quote }) =>
            quote && onPriced({ rail: "starknet", fragments: priced, cents, quote, ...(target ? { target } : {}) }),
        });
      }
    }
  }, [
    waitingWallet,
    activeRail,
    wallet.failed,
    wallet.payer,
    wallet.linkWalletTo,
    canPay,
    purchase,
    target,
    navigate,
    requestPrice,
    onPriced,
  ]);

  const pay = () => {
    if (!canPay) return;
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
    canPay: true,
    onPriced,
  });
  const refusal = shopRefusalOf(price.error);

  return (
    <div className="shop-stage" data-direct-checkout={target.kind === "seal" ? "seal" : `pack:${target.packId}`}>
      <div className="shop-direct-item">
        <Icon name={summary.icon} size={44} />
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
      <CheckoutFoot
        summary={summary}
        canPay
        activeRail={activeRail}
        tokens={tokens}
        wallet={wallet}
        busy={busy}
        onPay={pay}
      />
      <AppButton kind="quiet" className="w-full" data-clear-direct-target="" onClick={onClear}>
        {FRAGMENTS_PAGE_WORDS.buyFragmentsInstead}
      </AppButton>
    </div>
  );
};

const Choose = ({
  game,
  wallet,
  methods,
  onPriced,
}: {
  game: ShopGameRef;
  wallet: WalletState;
  methods: ShopPaymentMethods | undefined;
  onPriced: (paying: Paying) => void;
}) => {
  const [fragments, setFragments] = useState<number>(SEAL);
  const [customText, setCustomText] = useState("");
  const tokens = payTokensForToken(L2_LORDS);
  const parsedCustom = customText.trim() === "" ? null : Number(customText.trim());
  const customValid = parsedCustom !== null && Number.isSafeInteger(parsedCustom) && parsedCustom >= MIN_FRAGMENTS;
  const customError =
    customText.trim() !== "" && !customValid ? FRAGMENTS_PAGE_WORDS.customHint(MIN_FRAGMENTS) : undefined;
  const selectedAmount = parsedCustom !== null ? (customValid ? parsedCustom : 0) : fragments;
  const canPay = selectedAmount >= MIN_FRAGMENTS && customError === undefined;
  const displayAmount = canPay ? selectedAmount : fragments;
  const { rails, activeRail, setChosenRail, price, busy, pay } = useShopRailPay({
    game,
    wallet,
    methods,
    purchase: selectedAmount,
    canPay,
    onPriced,
  });

  return (
    <div className="shop-stage">
      <div className="shop-packs" data-fragment-packs>
        {PACKS.map((pack) => {
          const isSeal = pack.fragments === SEAL;
          const active = customText.trim() === "" && pack.fragments === fragments;
          return (
            <button
              key={pack.fragments}
              type="button"
              className="app-choice shop-pack"
              aria-pressed={active}
              onClick={() => {
                setCustomText("");
                setFragments(pack.fragments);
              }}
            >
              <span className="shop-pack__art" aria-hidden="true">
                <Icon name={isSeal ? "final-seal" : "fragment"} size={84} />
              </span>
              <span className="shop-pack__info">
                <span className="shop-pack__title">{FRAGMENTS_PAGE_WORDS.pack(pack.fragments)}</span>
                {isSeal && <span className="shop-pack__detail">{FRAGMENTS_PAGE_WORDS.sealPack}</span>}
              </span>
              <span className="shop-pack__price">{FRAGMENTS_PAGE_WORDS.price(pack.cents)}</span>
            </button>
          );
        })}
      </div>
      <div className="shop-custom" data-fragment-custom>
        <AppField
          label={FRAGMENTS_PAGE_WORDS.customLabel}
          type="number"
          inputMode="numeric"
          min={MIN_FRAGMENTS}
          step={10}
          placeholder={String(MIN_FRAGMENTS)}
          hint={FRAGMENTS_PAGE_WORDS.customHint(MIN_FRAGMENTS)}
          error={customError}
          icon="fragment"
          value={customText}
          onChange={(event) => setCustomText(event.target.value)}
        />
      </div>
      {rails.length > 1 && <RailSelector rails={rails} active={activeRail} onSelect={setChosenRail} />}
      {price.data && !price.data.quote && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.noPrice} />}
      {isDailyCap(price.error) && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.dailyCap} />}
      {price.isError && !isDailyCap(price.error) && <ServiceFailure service="season" error={price.error} retry={pay} />}
      <CheckoutFoot
        summary={purchaseSummary(displayAmount)}
        canPay={canPay}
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
  canPay,
  activeRail,
  tokens,
  wallet,
  busy,
  onPay,
}: {
  summary: ReturnType<typeof purchaseSummary>;
  canPay: boolean;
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
      {starknet && wallet.payer === undefined && wallet.failed ? (
        <WalletUnread onRetry={wallet.retry} />
      ) : (
        <>
          <AppButton
            kind="primary"
            size="lg"
            icon={summary.icon}
            className="w-full"
            disabled={!canPay}
            busy={busy}
            onClick={onPay}
          >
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
}: {
  payer: string;
  passkey: boolean;
  paying: Extract<Paying, { rail: "starknet" }>;
  onSent: (hash: string) => void;
}) => {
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
        <PayWith payer={payer} passkey={passkey} quote={paying.quote} cents={paying.cents} onSent={onSent} />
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

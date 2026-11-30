import "./fragments-page.css";

import { useLocation, useNavigate } from "react-router-dom";
import { FRAGMENT_CENTS, STORE_PRODUCTS, formatCharge, formatDollars } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  SEAL_EARN_BACK_DAYS,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_PRICE_CENTS,
} from "@bibliothecadao/eternum/game-client";

import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { shopItemMeaning, shopPackMeaning, WELCOME_PACK_HERO_URL } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import {
  packSavingsPercent,
  REPEATABLE_SHOP_PACKS,
  shopPackDetail,
  welcomePackSummary,
} from "@/ui/features/frontier/value/shop-items";
import { AppButton, AppChip, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { CardGrid } from "@/ui/design-system/kit/hud-elements";
import { shortAddress } from "@/ui/design-system/kit/address";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { FRAGMENTS_PAGE_WORDS, SHOP_WORDS, WORDS } from "@/ui/design-system/kit/words";

import { useLayout } from "../frame/layout";
import { PageFrame } from "../frame/page-frame";
import { gameRefOf, useDirectory } from "../herald";
import { Loading } from "../loading";
import { useGiftedSealCodes } from "../play/gifted-seal-codes";
import { SealCodeCard } from "../play/seal-code-card";
import { SignedInOnly } from "../profile/profile-pages";
import { linkWalletHref } from "../profile/settings-route";
import { nextOf } from "../return-path";
import { SEASON_SPENDS_FRAGMENTS, questBonusPercentOf } from "../season";
import { chooseSeason } from "../season-pick";
import { usePayer } from "../value/use-payer";
import type { ShopGameRef } from "./fragment-payment";
import type { DirectPurchaseTarget } from "./fragments-route";
import { GiftedSealCodesList, type GiftedSealCodesSurface } from "./gifted-seal-codes-list";
import { SEASON_ONE_REALM_SKINS, SeasonOneSkins } from "./season-one-skins";
import { ShopCheckoutDrawer, useShopCheckout, type CheckoutWalletState } from "./shop-checkout-drawer";

const PACKS = Object.values(STORE_PRODUCTS);
const SEAL = nativeFragmentConstants.SEAL_FRAGMENTS;
const SEAL_DAILY_DRIP = nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS;

type DirectoryFailure = { error: unknown; retry: () => void };

export const FragmentsPage = ({ spends = SEASON_SPENDS_FRAGMENTS }: { spends?: boolean } = {}) => {
  if (!spends) {
    return (
      <PageFrame title={WORDS.shop}>
        <SignedInOnly fallback={(card) => card}>{(_, owner) => <ShopClosed owner={owner} />}</SignedInOnly>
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
    {(account, owner) => <SignedInShopPage account={account} owner={owner} />}
  </SignedInOnly>
);

const SignedInShopPage = ({ account, owner }: { account: string; owner: string }) => {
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
  const wallet: CheckoutWalletState = { payer, failed, retry, linkWalletTo };
  const aside = webCheckout ? <ShopHeaderAside payer={payer} onLinkWallet={() => navigate(linkWalletTo)} /> : undefined;

  return (
    <PageFrame title={WORDS.shop} aside={aside}>
      {waitingDirectory ? (
        <Loading />
      ) : (
        <ShopWorkspace
          account={account}
          owner={owner}
          game={game}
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

const ShopWorkspace = ({
  account,
  owner,
  game,
  questBonusPercent,
  directoryFailure,
  wallet,
  passkey,
  next,
}: {
  account: string;
  owner: string;
  game: ShopGameRef | null;
  questBonusPercent: number | null;
  directoryFailure: DirectoryFailure | null;
  wallet: CheckoutWalletState;
  passkey: boolean;
  next: string | null;
}) => {
  const navigate = useNavigate();
  const phone = useLayout() === "phone";
  const webCheckout = allowsWebCheckout();
  const checkout = useShopCheckout({
    account,
    game,
    payer: wallet.payer,
    webCheckout,
    initialSelection: null,
  });
  const canBuyNow = webCheckout && game !== null;
  const offSeason = !directoryFailure && game === null;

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
        onBuyDirect={checkout.openDirect}
        onBuyFragments={checkout.openFragments}
      />
      <ShopCheckoutDrawer
        checkout={checkout}
        game={game}
        wallet={wallet}
        passkey={passkey}
        phone={phone}
        onDone={next ? () => navigate(next) : undefined}
      />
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

const shopGameOf = (search: string): ShopGameRef | null => {
  const params = new URLSearchParams(search);
  const chainId = params.get("chain");
  const gameId = Number(params.get("game"));
  return chainId && Number.isSafeInteger(gameId) && gameId > 0 ? { chainId, gameId } : null;
};

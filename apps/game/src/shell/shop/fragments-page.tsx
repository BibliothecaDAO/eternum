import "./fragments-page.css";

import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ANCIENT_SEAL, STORE_PRODUCTS } from "@bibliothecadao/types";
import { SEAL_PRICE_CENTS, SHOP_PACK_PRICE_CENTS } from "@bibliothecadao/eternum/game-client";

import type { SealCall } from "@/hooks/store/use-actions-in-flight";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { SEAL_ART_URL, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import {
  FragmentTile,
  OfferCard,
  OfferNote,
  OfferPair,
  OfferSection,
  OfferShelf,
  OfferShelves,
  offerTarget,
  PackTile,
  ShopOffers,
  type OfferBuy,
} from "@/ui/features/frontier/shop/shop-offers";
import {
  firstSealFor,
  SealConfirm,
  sealPrices,
  sealSales,
  type SealFor,
} from "@/ui/features/frontier/shop/shop-confirm";
import {
  packRetailCents,
  packSavingsPercent,
  REPEATABLE_SHOP_PACKS,
  purchaseItems,
} from "@/ui/features/frontier/value/shop-items";
import { AppButton, AppChip, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { shortAddress } from "@/ui/design-system/kit/address";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { FRAGMENTS_PAGE_WORDS, SHOP_WORDS, WORDS } from "@/ui/design-system/kit/words";

import { useLayout } from "../frame/layout";
import { PageFrame } from "../frame/page-frame";
import { useDirectory } from "../herald";
import { Loading } from "../loading";
import { useGiftedSealCodes } from "../play/gifted-seal-codes";
import { SealCodeCard } from "../play/seal-code-card";
import { SignedInOnly } from "../profile/profile-pages";
import { linkWalletHref } from "../profile/settings-route";
import { nextOf } from "../return-path";
import { SEASON_SPENDS_FRAGMENTS, questBonusPercentOf } from "../season";
import { usePayer } from "../value/use-payer";
import { useShopGameEntry, type ShopGameRef } from "./fragment-payment";
import { namedShopGameOf, shopGameOf, type DirectPurchaseTarget } from "./fragments-route";
import { APP_CONFIRM_SURFACE } from "./app-confirm-surface";
import { APP_GIFT_SURFACE } from "./app-gift-surface";
import { GiftedSealCodesList } from "./gifted-seal-codes-list";
import { useSealFragments, type SealFragments } from "./seal-fragments";
import { ShopCheckoutDrawer, useShopCheckout, type CheckoutWalletState } from "./shop-checkout-drawer";

const FRAGMENT_PRODUCTS = Object.entries(STORE_PRODUCTS) as [
  keyof typeof STORE_PRODUCTS,
  (typeof STORE_PRODUCTS)[keyof typeof STORE_PRODUCTS],
][];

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
  const explicitGame = namedShopGameOf(search);
  const games = directory.data?.games ?? [];
  const game = shopGameOf(search, games);
  const waitingDirectory = explicitGame === null && directory.isPending;
  const directoryFailure: DirectoryFailure | null =
    explicitGame === null && directory.isError
      ? { error: directory.error, retry: () => void directory.refetch() }
      : null;
  const questBonusPercent = questBonusPercentOf(useShopGameEntry(game));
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
  const owned = useOwnedOffers(game);

  if (!webCheckout) {
    return (
      <div className="shop-gallery shop-gallery--store" data-shop-page data-store-shell>
        <ShopGallery
          owner={owner}
          game={game}
          owned={owned}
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
        game={game}
        owned={owned}
        questBonusPercent={questBonusPercent}
        showBuyAction
        canBuyNow={canBuyNow}
        onBuyDirect={checkout.openDirect}
        onBuyFragments={checkout.openFragments}
      />
      <ShopCheckoutDrawer
        checkout={checkout}
        game={game}
        questBonusPercent={questBonusPercent}
        wallet={wallet}
        passkey={passkey}
        phone={phone}
        onDone={next ? () => navigate(next) : undefined}
      />
    </div>
  );
};

type OwnedOffers = { seal: boolean; welcome: boolean };

const useOwnedOffers = (game: ShopGameRef | null): OwnedOffers => {
  const state = useShopGameEntry(game)?.player_state;
  return { seal: state?.ancient_seal === true, welcome: state?.welcome_pack === true };
};

const SEAL_CALL_WORDS = {
  buy_seal: { busy: SHOP_WORDS.getting, failed: SHOP_WORDS.passFailed },
  buy_gift_seal: { busy: SHOP_WORDS.gifting, failed: SHOP_WORDS.giftFailed },
} satisfies Record<SealCall, { busy: string; failed: string }>;

const sealCallOf = (spend: SealFragments | null, call: SealCall) => ({
  spend: spend && (() => spend.buy(call)),
  busy: spend?.sending ? SEAL_CALL_WORDS[spend.sending].busy : null,
});

const SealNote = ({ spend, gift }: { spend: SealFragments | null; gift: boolean }) => {
  if (spend?.failed) return <OfferNote tone="bad" line={SEAL_CALL_WORDS[spend.failed].failed} />;
  return gift ? <OfferNote line={SHOP_WORDS.giftNote} /> : null;
};

const WelcomeNote = ({ owned, showBuyAction }: { owned: OwnedOffers; showBuyAction: boolean }) => {
  if (owned.welcome) return showBuyAction ? <OfferNote line={SHOP_WORDS.giftNote} /> : null;
  return owned.seal ? <OfferNote line={SHOP_WORDS.bonusHeld(ANCIENT_SEAL)} /> : null;
};

const ShopGallery = ({
  owner,
  game,
  owned,
  questBonusPercent,
  showBuyAction,
  canBuyNow,
  onBuyDirect,
  onBuyFragments,
}: {
  owner: string;
  game: ShopGameRef | null;
  owned: OwnedOffers;
  questBonusPercent: number | null;
  showBuyAction: boolean;
  canBuyNow: boolean;
  onBuyDirect: (target: DirectPurchaseTarget) => void;
  onBuyFragments: (fragments: number) => void;
}) => {
  const giftsQuery = useGiftedSealCodes(owner);
  const gifts = giftsQuery.data?.gifts ?? [];
  const sealSpend = useSealFragments(game, owner);
  const [sealFor, setSealFor] = useState<SealFor | null>(null);
  const sales = sealSales({
    held: owned.seal,
    me: sealCallOf(sealSpend, "buy_seal"),
    gift: sealCallOf(sealSpend, "buy_gift_seal"),
    dollars: showBuyAction,
  });
  const sealSale = sales.me ?? sales.gift;
  const buy = (target: DirectPurchaseTarget): OfferBuy | null =>
    showBuyAction
      ? { target: offerTarget.direct(target), disabled: !canBuyNow, onBuy: () => onBuyDirect(target) }
      : null;
  return (
    <div className="shop-spend" data-shop-spend>
      <ShopOffers surface="app">
        <OfferPair>
          <OfferCard
            offer="Welcome"
            title={SHOP_WORDS.packs.Welcome}
            art={shopPackArt("Welcome")}
            perks={purchaseItems({ kind: "pack", packId: "Welcome" }, questBonusPercent)}
            owned={owned.welcome}
            savings={packSavingsPercent("Welcome")}
            wasCents={packRetailCents("Welcome")}
            prices={[{ dollars: SHOP_PACK_PRICE_CENTS.Welcome }]}
            buy={buy(
              owned.welcome ? { kind: "pack", packId: "Welcome", gift: true } : { kind: "pack", packId: "Welcome" },
            )}
            note={<WelcomeNote owned={owned} showBuyAction={showBuyAction} />}
          />
          <OfferCard
            offer="seal"
            title={SHOP_WORDS.pass}
            art={SEAL_ART_URL}
            perks={purchaseItems({ kind: "seal" }, questBonusPercent)}
            owned={owned.seal}
            savings={null}
            wasCents={null}
            prices={sealSale ? sealPrices(sealSale) : [{ dollars: SEAL_PRICE_CENTS }]}
            buy={
              sealSale && {
                target: offerTarget.direct(sealSale.target),
                disabled: !canBuyNow && sealSpend === null,
                onBuy: () => setSealFor(firstSealFor(sales)),
              }
            }
            note={<SealNote spend={sealSpend} gift={owned.seal && showBuyAction} />}
          />
        </OfferPair>
        <OfferShelves>
          <OfferSection title={SHOP_WORDS.packsHeading} tiles={REPEATABLE_SHOP_PACKS.length}>
            <OfferShelf data-app-shop-packs="">
              {REPEATABLE_SHOP_PACKS.map((packId) => (
                <PackTile key={packId} packId={packId} buy={buy({ kind: "pack", packId })} />
              ))}
            </OfferShelf>
          </OfferSection>
          {showBuyAction && (
            <OfferSection title={SHOP_WORDS.fragmentsHeading} tiles={FRAGMENT_PRODUCTS.length}>
              <OfferShelf data-fragment-packs="">
                {FRAGMENT_PRODUCTS.map(([product, pack]) => (
                  <FragmentTile
                    key={product}
                    product={product}
                    buy={{
                      target: offerTarget.fragments(pack.fragments),
                      disabled: !canBuyNow,
                      onBuy: () => onBuyFragments(pack.fragments),
                    }}
                  />
                ))}
              </OfferShelf>
            </OfferSection>
          )}
        </OfferShelves>
      </ShopOffers>
      {sealFor && (
        <SealConfirm
          surface={APP_CONFIRM_SURFACE}
          sales={sales}
          sealFor={sealFor}
          onSealFor={setSealFor}
          fragments={sealSpend?.fragments ?? 0}
          webCheckout={showBuyAction}
          onCheckout={onBuyDirect}
          onDone={() => setSealFor((current) => (current === sealFor ? null : current))}
        />
      )}
      <div className="shop-code-column">
        <SealCodeCard owner={owner} embedded />
        {gifts.length > 0 && <GiftedSealCodesList gifts={gifts} surface={APP_GIFT_SURFACE} />}
      </div>
    </div>
  );
};

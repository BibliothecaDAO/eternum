import "./fragments-page.css";

import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { sharedWords, STORE_PRODUCTS } from "@bibliothecadao/types";
import {
  packRetailCents,
  packSavingsPercent,
  shopItemKindsFor,
  shopPacksOffered,
  SEAL_PRICE_CENTS,
  SHOP_PACK_PRICE_CENTS,
} from "@bibliothecadao/eternum/game-client";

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
  SEAL_CALL_WORDS,
  SealConfirm,
  sealPrices,
  sealSales,
  type SealFor,
} from "@/ui/features/frontier/shop/shop-confirm";
import { purchaseItems } from "@/ui/features/frontier/value/shop-items";
import { AppButton, AppChip, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { shortAddress } from "@/ui/design-system/kit/address";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { words } from "@/ui/design-system/kit/words";

import { useLayout } from "../frame/layout";
import { PageFrame } from "../frame/page-frame";
import { useCurrentSeason, useDirectory } from "../herald";
import { Loading } from "../loading";
import { useGiftedSealCodes } from "../play/gifted-seal-codes";
import { SealCodeCard } from "../play/seal-code-card";
import { SignedInOnly } from "../profile/profile-pages";
import { linkWalletHref } from "../profile/settings-route";
import { nextOf } from "../return-path";
import { SEASON_SPENDS_FRAGMENTS, questBonusOf } from "../season";
import { useShopGameEntry, type ShopGameRef } from "./fragment-payment";
import { namedShopGameOf, sellsNothingIn, shopGameOf, type DirectPurchaseTarget } from "./fragments-route";
import { APP_CONFIRM_SURFACE } from "./app-confirm-surface";
import { APP_GIFT_SURFACE } from "./app-gift-surface";
import { GiftedSealCodesList } from "./gifted-seal-codes-list";
import { GameSupplies } from "./game-supplies";
import { useSealFragments, type SealFragments } from "./seal-fragments";
import {
  ShopCheckoutDrawer,
  useCheckoutWallet,
  useShopCheckout,
  type CheckoutWalletState,
} from "./shop-checkout-drawer";

const FRAGMENT_PRODUCTS = Object.entries(STORE_PRODUCTS) as [
  keyof typeof STORE_PRODUCTS,
  (typeof STORE_PRODUCTS)[keyof typeof STORE_PRODUCTS],
][];

type DirectoryFailure = { error: unknown; retry: () => void };

export const FragmentsPage = ({ spends = SEASON_SPENDS_FRAGMENTS }: { spends?: boolean } = {}) => {
  if (!spends) {
    return (
      <PageFrame title={words.app.shop}>
        <SignedInOnly fallback={(card) => card}>{(_, owner) => <ShopClosed owner={owner} />}</SignedInOnly>
      </PageFrame>
    );
  }
  return <OpenFragmentsPage />;
};

const ShopClosed = ({ owner }: { owner: string | null }) => (
  <div className="shop-closed" data-shop-page data-shop-closed>
    <AppPanel title={words.fragmentsPage.closedTitle} icon="fragment">
      <div className="flex flex-col gap-4">
        <AppNotice line={words.fragmentsPage.closedLine} />
        <SealCodeCard owner={owner} />
      </div>
    </AppPanel>
  </div>
);

const OpenFragmentsPage = () => (
  <SignedInOnly fallback={(card) => <PageFrame title={words.app.shop}>{card}</PageFrame>}>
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
  const questBonusPercent = questBonusOf(useShopGameEntry(game))?.full ?? null;
  const webCheckout = allowsWebCheckout();
  const linkWalletTo = linkWalletHref(`${pathname}${search}`);
  const { wallet, passkey } = useCheckoutWallet(linkWalletTo);
  const aside = webCheckout ? (
    <ShopHeaderAside payer={wallet.payer} onLinkWallet={() => navigate(linkWalletTo)} />
  ) : undefined;

  return (
    <PageFrame title={words.app.shop} aside={aside}>
      {waitingDirectory ? (
        <Loading />
      ) : (
        <ShopWorkspace
          account={account}
          owner={owner}
          game={game}
          sellsNothing={game !== null && sellsNothingIn(game, games)}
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
        {words.fragmentsPage.linkWallet}
      </AppButton>
    );
  }
  return null;
};

const ShopWorkspace = ({
  account,
  owner,
  game,
  sellsNothing,
  questBonusPercent,
  directoryFailure,
  wallet,
  passkey,
  next,
}: {
  account: string;
  owner: string;
  game: ShopGameRef | null;
  sellsNothing: boolean;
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
  const canBuyNow = webCheckout && game !== null && !sellsNothing;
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
        <AppNotice line={words.fragmentsPage.webCheckoutOnly} />
      </div>
    );
  }

  return (
    <div className="shop-gallery" data-shop-page data-shop-layout="option-b">
      {directoryFailure && (
        <ServiceFailure service="season" error={directoryFailure.error} retry={directoryFailure.retry} />
      )}
      {sellsNothing && (
        <div data-shop-sells-nothing>
          <AppNotice line={words.fragmentsPage.refused.no_shop_outside_a_frontier_game} />
        </div>
      )}
      {offSeason && (
        <div className="shop-offseason-banner" data-shop-offseason>
          <AppNotice line={words.fragmentsPage.noLiveSeason} />
          {phone && wallet.payer === null && (
            <AppButton
              kind="secondary"
              icon="lords"
              className="w-full"
              data-shop-link-wallet
              onClick={() => navigate(wallet.linkWalletTo)}
            >
              {words.fragmentsPage.linkWallet}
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
        onBuyDirect={checkout.open}
        onBuyFragments={checkout.open}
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

const sealCallOf = (spend: SealFragments | null, call: SealCall) => ({
  spend: spend?.sold(call) ? () => spend.buy(call) : null,
  busy: spend?.sending ? SEAL_CALL_WORDS[spend.sending].busy : null,
});

const SealNote = ({ spend, gift }: { spend: SealFragments | null; gift: boolean }) => {
  if (spend?.failed) return <OfferNote tone="bad" line={SEAL_CALL_WORDS[spend.failed].failed} />;
  return gift ? <OfferNote line={words.shop.giftNote} /> : null;
};

const WelcomeNote = ({ owned, showBuyAction }: { owned: OwnedOffers; showBuyAction: boolean }) => {
  if (owned.welcome) return showBuyAction ? <OfferNote line={words.shop.giftNote} /> : null;
  return owned.seal ? <OfferNote line={words.shop.bonusHeld(sharedWords.ancientSeal)} /> : null;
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
  const season = useCurrentSeason(game);
  const packs = shopPacksOffered(season);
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
            title={words.shop.packs.Welcome}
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
            title={words.shop.pass}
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
          <OfferSection title={words.shop.packsHeading} tiles={packs.length}>
            <OfferShelf data-app-shop-packs="">
              {packs.map((packId) => (
                <PackTile key={packId} packId={packId} buy={buy({ kind: "pack", packId })} />
              ))}
            </OfferShelf>
          </OfferSection>
          {showBuyAction && (
            <OfferSection title={words.shop.fragmentsHeading} tiles={FRAGMENT_PRODUCTS.length}>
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
          glory={null}
          webCheckout={showBuyAction}
          onCheckout={onBuyDirect}
          onDone={() => setSealFor((current) => (current === sealFor ? null : current))}
        />
      )}
      <div className="shop-code-row">
        <div className="shop-code-column">
          <SealCodeCard owner={owner} embedded />
          {gifts.length > 0 && <GiftedSealCodesList gifts={gifts} surface={APP_GIFT_SURFACE} />}
        </div>
        <GameSupplies items={shopItemKindsFor(season, game?.gameId ?? null)} />
      </div>
    </div>
  );
};

import { type SHOP_PACKS, shopItemKindsFor, shopPacksOffered } from "@bibliothecadao/eternum/game-client";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import type { SealCall } from "@/hooks/store/use-actions-in-flight";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { useCurrentSeason, useDirectory } from "@/shell/herald";
import { nextOf } from "@/shell/return-path";
import { questBonusOf } from "@/shell/season";
import { useShopGameEntry } from "@/shell/shop/fragment-payment";
import { namedShopGameOf, sellsNothingIn, type ShopOrder, shopGameOf } from "@/shell/shop/fragments-route";
import { useMomentOffers } from "@/shell/shop/open-moment-packs";
import { type SealFragments, useSealFragments } from "@/shell/shop/seal-fragments";
import { useShopCheckout } from "@/shell/shop/use-shop-checkout";
import { usePayer } from "@/shell/value/use-payer";
import { words } from "@/ui/design-system/kit/words";
import { SEAL_CALL_WORDS, sealSales } from "@/ui/features/frontier/shop/shop-confirm";

import { type ShopOpening, useShopOpening } from "./use-shop-opening";

export type ShopTab = "packs" | "fragments" | "items";
export type PackId = keyof typeof SHOP_PACKS;
export type ShopView = ReturnType<typeof useShopView>["view"];

export const useShopView = (account: string, owner: string) => {
  const { search } = useLocation();
  const navigate = useNavigate();
  const [tab, chooseTab] = useState<ShopTab>("packs");
  const directory = useDirectory();
  const opening = useShopOpening();
  const games = directory.data?.games ?? [];
  const isNamed = namedShopGameOf(search) !== null;
  const game = shopGameOf(search, games);
  const entry = useShopGameEntry(game);
  const season = useCurrentSeason(game);
  const moments = useMomentOffers(game);
  const spend = useSealFragments(game, owner);
  const payer = usePayer();
  const webCheckout = allowsWebCheckout();
  const checkout = useShopCheckout({ account, game, webCheckout, initialSelection: null });
  const owned = {
    seal: entry?.player_state?.ancient_seal === true,
    welcome: entry?.player_state?.welcome_pack === true,
  };
  const questBonusPercent = questBonusOf(entry)?.full ?? null;
  const sellsNothing = game !== null && sellsNothingIn(game, games);
  const isUnread = !isNamed && directory.isError;
  const next = nextOf(search);
  const canBuyNow = webCheckout && game !== null && !sellsNothing;
  return {
    view: {
      state: shelfState(opening, !isNamed && directory.isPending),
      closedLine: opening.closedLine,
      tab,
      chooseTab,
      packs: [...(moments.data?.open ?? []), ...shopPacksOffered(season, game?.gameId ?? null)],
      closedPacks: (canBuyNow && moments.data?.closed) || [],
      gift: canBuyNow && moments.data?.owesGift ? giftLine(checkout.hasDelivered) : null,
      momentsUnread: moments.error,
      items: shopItemKindsFor(season, game?.gameId ?? null),
      owned,
      questBonusPercent,
      sellsInDollars: webCheckout,
      canBuyNow,
      buy: (order: ShopOrder) => checkout.open(order),
      sales: sealSales({
        held: owned.seal,
        me: sealCallOf(spend, "buy_seal"),
        gift: sealCallOf(spend, "buy_gift_seal"),
        dollars: webCheckout,
      }),
      sealFailure: spend?.failed ? SEAL_CALL_WORDS[spend.failed].failed : null,
      fragments: spend?.fragments ?? 0,
      buyItem: game && entry?.player_state?.fragment_spends?.includes("BuyItem") ? { game, owner } : null,
      notice: shopNotice({ webCheckout, sellsNothing, offSeason: !isUnread && !directory.isPending && game === null }),
      unread: opening.unread ?? (isUnread ? { error: directory.error, retry: () => void directory.refetch() } : null),
    },
    payment: { checkout, game, questBonusPercent, payer, onDone: next ? () => navigate(next) : undefined },
  };
};

const giftLine = (hasPaid: boolean) => (hasPaid ? ("onItsWay" as const) : ("line" as const));

const shelfState = ({ isPending, unread }: ShopOpening, isDirectoryPending: boolean) => {
  if (unread) return "unread" as const;
  return isPending || isDirectoryPending ? ("loading" as const) : ("ready" as const);
};

const sealCallOf = (spend: SealFragments | null, call: SealCall) => ({
  spend: spend?.sold(call) ? () => spend.buy(call) : null,
  busy: spend?.sending ? SEAL_CALL_WORDS[spend.sending].busy : null,
});

const shopNotice = (shop: { webCheckout: boolean; sellsNothing: boolean; offSeason: boolean }): string | null => {
  if (!shop.webCheckout) return words.fragmentsPage.webCheckoutOnly;
  if (shop.sellsNothing) return words.fragmentsPage.refused.no_shop_outside_a_frontier_game;
  return shop.offSeason ? words.fragmentsPage.noLiveSeason : null;
};

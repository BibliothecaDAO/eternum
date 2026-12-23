import type { FragmentSpendCommand } from "@bibliothecadao/eternum";
import { useLocation, useNavigate } from "react-router-dom";

import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { sendGameOrder } from "@/shell/game-order";
import { useAwaitDirectoryBlock, useCurrentSeason, useDirectory } from "@/shell/herald";
import { nextOf } from "@/shell/return-path";
import { questBonusOf } from "@/shell/season";
import { useShopGameEntry } from "@/shell/shop/fragment-payment";
import { namedShopGameOf, sellsNothingIn, shopGameOf, type ShopOrder } from "@/shell/shop/fragments-route";
import { NEWCOMER_OFFERS, useMomentOffers } from "@/shell/shop/open-moment-packs";
import type { SendShopOrder } from "@/shell/shop/shop-orders";
import { useShopCheckout } from "@/shell/shop/use-shop-checkout";
import { usePayer } from "@/shell/value/use-payer";
import { words } from "@/ui/design-system/kit/words";

import { type ShopOpening, useShopOpening } from "./use-shop-opening";
import { type ShopView, useShopView } from "./use-shop-view";
import type { WantedPurchase } from "./wanted-purchase";

const useShopDay = () => {
  const { search } = useLocation();
  const directory = useDirectory();
  const opening = useShopOpening();
  const games = directory.data?.games ?? [];
  const isNamed = namedShopGameOf(search) !== null;
  const game = shopGameOf(search, games);
  const entry = useShopGameEntry(game);
  const season = useCurrentSeason(game);
  const moments = useMomentOffers(game);
  const sellsNothing = game !== null && sellsNothingIn(game, games);
  const isUnread = !isNamed && directory.isError;
  return {
    game,
    directory,
    player: entry?.player_state,
    unreadMoments: moments.error,
    facts: {
      game,
      state: shelfState(opening, !isNamed && directory.isPending),
      closedLine: opening.closedLine,
      notice: shopNotice({ sellsNothing, offSeason: !isUnread && !directory.isPending && game === null }),
      unread: opening.unread ?? (isUnread ? { error: directory.error, retry: () => void directory.refetch() } : null),
      season,
      moments,
      questBonusPercent: questBonusOf(entry)?.full ?? null,
      sellsNow: game !== null && !sellsNothing,
    },
  };
};

export const useVisitorShop = (want: (wanted: WantedPurchase) => void): ShopView => {
  const { facts } = useShopDay();
  return useShopView({
    ...facts,
    moments: { ...facts.moments, data: NEWCOMER_OFFERS },
    owner: "",
    send: refuseVisitor,
    holdings: {
      seal: false,
      welcome: false,
      fragments: 0,
      items: null,
      sold: new Set(facts.sellsNow ? VISITOR_MAY_ASK : []),
    },
    hasPaid: false,
    buy: (order) => want(wantedOrder(order)),
  });
};

export const useLauncherShop = (account: string, owner: string) => {
  const { search } = useLocation();
  const navigate = useNavigate();
  const awaitDirectoryBlock = useAwaitDirectoryBlock();
  const { game, directory, player, unreadMoments, facts } = useShopDay();
  const payer = usePayer();
  const checkout = useShopCheckout({ account, game, webCheckout: allowsWebCheckout(), initialSelection: null });
  const next = nextOf(search);

  const send: SendShopOrder = async (order, retrying) => {
    if (!game) return;
    const block = await sendGameOrder(game, owner, retrying, (client, signer) =>
      order(client.setup.systemCalls, signer),
    );
    if (block === null) void directory.refetch();
    else awaitDirectoryBlock(block);
  };

  const view = useShopView({
    ...facts,
    owner,
    send,
    holdings: {
      seal: player?.ancient_seal === true,
      welcome: player?.welcome_pack === true,
      fragments: player?.fragments ?? null,
      items: null,
      sold: new Set(player?.fragment_spends ?? []),
    },
    hasPaid: checkout.hasDelivered,
    buy: checkout.open,
  });
  return {
    view,
    unreadMoments,
    payment: {
      checkout,
      game,
      questBonusPercent: facts.questBonusPercent,
      payer,
      onDone: next ? () => navigate(next) : undefined,
    },
  };
};

const VISITOR_MAY_ASK = ["BuySeal", "BuyGiftSeal", "BuyItem"] as const satisfies readonly FragmentSpendCommand[];

const refuseVisitor: SendShopOrder = () => Promise.reject(new Error("A visitor signs in before an order"));

const wantedOrder = (order: ShopOrder): WantedPurchase =>
  typeof order === "number" ? { kind: "fragments", fragments: order } : order;

const shelfState = ({ isPending, unread }: ShopOpening, isDirectoryPending: boolean) => {
  if (unread) return "unread" as const;
  return isPending || isDirectoryPending ? ("loading" as const) : ("ready" as const);
};

const shopNotice = (shop: { sellsNothing: boolean; offSeason: boolean }): string | null => {
  if (!allowsWebCheckout()) return words.fragmentsPage.webCheckoutOnly;
  if (shop.sellsNothing) return words.fragmentsPage.refused.no_shop_outside_a_frontier_game;
  return shop.offSeason ? words.fragmentsPage.noLiveSeason : null;
};

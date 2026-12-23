import { useLocation, useNavigate } from "react-router-dom";

import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { sendGameOrder } from "@/shell/game-order";
import { useAwaitDirectoryBlock, useCurrentSeason, useDirectory } from "@/shell/herald";
import { nextOf } from "@/shell/return-path";
import { questBonusOf } from "@/shell/season";
import { useShopGameEntry } from "@/shell/shop/fragment-payment";
import { namedShopGameOf, sellsNothingIn, shopGameOf } from "@/shell/shop/fragments-route";
import { useMomentOffers } from "@/shell/shop/open-moment-packs";
import type { SendShopOrder } from "@/shell/shop/shop-orders";
import { useShopCheckout } from "@/shell/shop/use-shop-checkout";
import { usePayer } from "@/shell/value/use-payer";
import { words } from "@/ui/design-system/kit/words";

import { type ShopOpening, useShopOpening } from "./use-shop-opening";
import { useShopView } from "./use-shop-view";

export const useLauncherShop = (account: string, owner: string) => {
  const { search } = useLocation();
  const navigate = useNavigate();
  const directory = useDirectory();
  const awaitDirectoryBlock = useAwaitDirectoryBlock();
  const opening = useShopOpening();
  const games = directory.data?.games ?? [];
  const isNamed = namedShopGameOf(search) !== null;
  const game = shopGameOf(search, games);
  const entry = useShopGameEntry(game);
  const season = useCurrentSeason(game);
  const moments = useMomentOffers(game);
  const payer = usePayer();
  const checkout = useShopCheckout({ account, game, webCheckout: allowsWebCheckout(), initialSelection: null });
  const sellsNothing = game !== null && sellsNothingIn(game, games);
  const isUnread = !isNamed && directory.isError;
  const player = entry?.player_state;
  const questBonusPercent = questBonusOf(entry)?.full ?? null;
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
    game,
    owner,
    send,
    holdings: {
      seal: player?.ancient_seal === true,
      welcome: player?.welcome_pack === true,
      fragments: player?.fragments ?? null,
      items: null,
      sold: new Set(player?.fragment_spends ?? []),
    },
    state: shelfState(opening, !isNamed && directory.isPending),
    closedLine: opening.closedLine,
    notice: shopNotice({ sellsNothing, offSeason: !isUnread && !directory.isPending && game === null }),
    unread: opening.unread ?? (isUnread ? { error: directory.error, retry: () => void directory.refetch() } : null),
    season,
    moments: moments.data,
    questBonusPercent,
    sellsNow: game !== null && !sellsNothing,
    hasPaid: checkout.hasDelivered,
    buy: checkout.open,
  });
  return {
    view,
    unreadMoments: moments.error,
    payment: { checkout, game, questBonusPercent, payer, onDone: next ? () => navigate(next) : undefined },
  };
};

const shelfState = ({ isPending, unread }: ShopOpening, isDirectoryPending: boolean) => {
  if (unread) return "unread" as const;
  return isPending || isDirectoryPending ? ("loading" as const) : ("ready" as const);
};

const shopNotice = (shop: { sellsNothing: boolean; offSeason: boolean }): string | null => {
  if (!allowsWebCheckout()) return words.fragmentsPage.webCheckoutOnly;
  if (shop.sellsNothing) return words.fragmentsPage.refused.no_shop_outside_a_frontier_game;
  return shop.offSeason ? words.fragmentsPage.noLiveSeason : null;
};

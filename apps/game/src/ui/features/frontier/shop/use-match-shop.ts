import { configManager, type FragmentSpendCommand, readSeasonPass } from "@bibliothecadao/eternum";
import { currentSeasonIn, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { useCallback, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

import { useGame } from "@/hooks/context/game-context";
import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useReadingAtBlockTime } from "@/hooks/helpers/use-block-timestamp";
import { IS_DEV_ENVIRONMENT } from "@/shell/frame/environment";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useShopView } from "@/launcher/shop/use-shop-view";
import { useReportedFailure } from "@/launcher/windows/service-failure";
import { parsePlayRoute } from "@/play/navigation/play-route";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { useRealmsPlayer } from "@/shell/herald";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import { useInGameShopCheckoutStore } from "@/shell/shop/in-game-checkout-store";
import { useMomentOffers } from "@/shell/shop/open-moment-packs";
import { paymentInFlightOf } from "@/shell/shop/payment-in-flight";
import type { SendShopOrder } from "@/shell/shop/shop-orders";
import { useHasDelivered } from "@/shell/shop/use-shop-checkout";
import { untilSettled } from "@/sync/action-outcome";
import { words } from "@/ui/design-system/kit/words";

import { useFragmentCommandEnabled, useFragmentsHeld, useFragmentsSold } from "../value/fragments";
import { readAccountItems, readPackClaimed } from "../value/shop-items";
import { useQuestBonusPercents } from "../value/use-quest-bonus-percents";

const MATCH_MODELS = ["Seal", "PackClaimed", "AccountItem", "CurrentSeason"] as const;

const openingLine = (now: number) => {
  if (IS_DEV_ENVIRONMENT) return null;
  const { startMainAt } = configManager.getSeasonConfig();
  return now < startMainAt ? words.shop.opensOn(startMainAt) : null;
};

export const useMatchShop = () => {
  const { setup, account } = useGame();
  const identity = useIdentitySession();
  const player = useRealmsPlayer().data ?? null;
  const game = parsePlayRoute(useLocation());
  const moments = useMomentOffers(game);
  const fragments = useFragmentsHeld();
  const isSelling = useFragmentsSold();
  const opening = useReadingAtBlockTime(openingLine);
  const sold = useSoldForFragments();
  const hasPaid = useHasDelivered(player);
  const questBonusPercent = useQuestBonusPercents()?.full ?? null;
  const owned = useOwnedInMatch(account.account.address);

  const buy = (order: ShopOrder | null) => {
    if (allowsWebCheckout() && game) useInGameShopCheckoutStore.getState().open(game, order, questBonusPercent);
  };
  useResumedPayment(player, () => buy(null));

  const send: SendShopOrder = async (order) => {
    await untilSettled(order(setup.systemCalls, account.account as Parameters<typeof order>[1]) as Promise<object>);
  };

  useReportedFailure("season", moments.error);

  return useShopView({
    game,
    account: player,
    owner: (identity.status === "signed-in" && notificationOwnerOf(identity.session)) || "",
    send,
    holdings: {
      seal: owned.seal === true,
      welcome: owned.welcome,
      fragments,
      items: owned.items,
      sold,
    },
    state: owned.seal === null || fragments === null ? "loading" : "ready",
    closedLine: isSelling ? opening : words.fragmentsPage.closedLine,
    notice: allowsWebCheckout() ? null : words.fragmentsPage.webCheckoutOnly,
    unread: null,
    season: owned.season,
    moments,
    questBonusPercent,
    sellsNow: isSelling && opening === null,
    hasPaid,
    buy,
  });
};

const useOwnedInMatch = (address: string) =>
  useNativeSelection(
    MATCH_MODELS,
    useCallback(
      (store: NativeFactStore) => {
        const gameId = configManager.getActiveGameId();
        const account = BigInt(address);
        return {
          seal: readSeasonPass(store, gameId, account).known?.present ?? null,
          welcome: readPackClaimed(store, gameId, account, "Welcome"),
          items: readAccountItems(store, gameId, account),
          season: currentSeasonIn(store),
        };
      },
      [address],
    ),
  );

const useSoldForFragments = (): ReadonlySet<FragmentSpendCommand> => {
  const isSold = {
    BuySeal: useFragmentCommandEnabled("BuySeal"),
    BuyGiftSeal: useFragmentCommandEnabled("BuyGiftSeal"),
    BuyItem: useFragmentCommandEnabled("BuyItem"),
  };
  return new Set((Object.keys(isSold) as (keyof typeof isSold)[]).filter((command) => isSold[command]));
};

const useResumedPayment = (player: string | null, resume: () => void) => {
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || player === null || paymentInFlightOf(player) === null) return;
    resumed.current = true;
    resume();
  }, [player, resume]);
};

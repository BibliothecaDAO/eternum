import { useCallback, useEffect, useMemo } from "react";
import { configManager } from "@bibliothecadao/eternum";
import { create } from "zustand";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";

import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { getActiveGame } from "@/runtime/world/store";
import { useAccountHistory } from "@/shell/profile/account-history";
import { useInGameShopCheckoutStore } from "@/shell/shop/in-game-checkout-store";
import { type Reward, RewardCard } from "@/launcher/windows/reward-card";
import { useOpeningOwner, useStandingPrompt } from "@/shell/standing-prompts";
import { shopPackMeaning, STARKNET_BUNKER_ICON } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatExact } from "@bibliothecadao/types";

import { useQuestBonusPercents } from "../value/use-quest-bonus-percents";
import { fragmentsItem, purchaseItems, type OfferItem } from "../value/shop-items";
import { GIFT_MODELS, readAccountGifts, type AccountGift, type GiftAccount } from "./account-gifts";

const GIFT_RECHECK_SECONDS = 10;

const useWaitingGift = create<{ waits: boolean }>(() => ({ waits: false }));

export const useGiftWaits = (): boolean => useWaitingGift(({ waits }) => waits);

const useMarkTheDay = (waits: boolean): void =>
  useEffect(() => {
    useWaitingGift.setState({ waits });
    return () => useWaitingGift.setState({ waits: false });
  }, [waits]);

export const GiftReveal = ({ player, waitsForCalm }: { player: string | null; waitsForCalm: boolean }) => {
  const owner = useOpeningOwner();
  const history = useAccountHistory(owner);
  const at = useGiftAccount(player);
  const sent = history.data?.gifts;
  const select = useCallback(
    (store: NativeFactStore) => (at ? readAccountGifts(store, at, sent ?? []) : { fresh: [], unlisted: [] }),
    [at, sent],
  );
  const gifts = useNativeSelection(GIFT_MODELS, select);
  useRecheckUnlisted(gifts.unlisted, history.refetch);
  const checkingOut = useInGameShopCheckoutStore((state) => state.request !== null);
  const questBonus = useQuestBonusPercents()?.full ?? null;
  const prompt = useStandingPrompt(
    "gift-reveal",
    !checkingOut,
    gifts.fresh.map((gift) => gift.line),
  );
  useMarkTheDay(prompt.waits && waitsForCalm);
  const shown = gifts.fresh.filter((gift) => prompt.told.includes(gift.line));
  if (!prompt.open || shown.length === 0) return null;
  return <GiftRevealCard gifts={shown} questBonusPercent={questBonus} onCollect={prompt.close} />;
};

export const GiftRevealCard = ({
  gifts,
  questBonusPercent,
  onCollect,
}: {
  gifts: readonly AccountGift[];
  questBonusPercent: number | null;
  onCollect: () => void;
}) => {
  const alone = gifts.length === 1 ? gifts[0]! : null;
  return (
    <RewardCard
      title={alone ? words.gifts.one : words.gifts.several}
      medal={giftMedal(gifts)}
      reason={alone?.reason ?? undefined}
      rewards={alone ? giftRewards(alone, questBonusPercent) : gifts.flatMap(groupedRewards)}
      onCollect={onCollect}
    />
  );
};

const useGiftAccount = (player: string | null): GiftAccount | null => {
  const chainId = getActiveGame()?.chainId ?? null;
  const gameId = configManager.getActiveGameId();
  return useMemo(
    () => (player !== null && chainId !== null ? { chainId, gameId, account: BigInt(player) } : null),
    [player, chainId, gameId],
  );
};

const useRecheckUnlisted = (unlisted: readonly string[], recheck: () => unknown) => {
  const lines = unlisted.join(" ");
  useEffect(() => {
    if (!lines) return;
    void recheck();
    const again = window.setTimeout(() => void recheck(), GIFT_RECHECK_SECONDS * 1_000);
    return () => window.clearTimeout(again);
  }, [lines, recheck]);
};

const BUNKER_SKIN: OfferItem = {
  icon: STARKNET_BUNKER_ICON,
  get figure() {
    return words.cosmetics.bunkerSkin.figure;
  },
  get label() {
    return words.cosmetics.bunkerSkin.label;
  },
  get line() {
    return words.cosmetics.starknetBunker;
  },
};

const giftRewards = (gift: AccountGift, questBonusPercent: number | null): readonly OfferItem[] => {
  switch (gift.kind) {
    case "fragments":
      return [fragmentsItem(gift.amount)];
    case "pack":
      return purchaseItems({ kind: "pack", packId: gift.packId }, questBonusPercent);
    case "seal":
      return purchaseItems({ kind: "seal" }, questBonusPercent);
    case "bunker":
      return [BUNKER_SKIN, fragmentsItem(gift.amount)];
  }
};

const groupedRewards = (gift: AccountGift): readonly Reward[] => {
  const reason = gift.reason ?? undefined;
  const one = `+${formatExact(1)}`;
  switch (gift.kind) {
    case "fragments":
      return [{ ...fragmentsItem(gift.amount), reason }];
    case "pack": {
      const name = words.shop.packs[gift.packId];
      return [{ icon: shopPackMeaning(gift.packId), figure: one, label: name, line: name, reason }];
    }
    case "seal": {
      const name = words.fragmentsPage.sealCardTitle;
      return [{ icon: "final-seal", figure: one, label: name, line: name, reason }];
    }
    case "bunker":
      return [
        { ...BUNKER_SKIN, reason },
        { ...fragmentsItem(gift.amount), reason },
      ];
  }
};

const giftMedal = (gifts: readonly AccountGift[]): IconMeaning => {
  const pack = gifts.find((gift): gift is Extract<AccountGift, { kind: "pack" }> => gift.kind === "pack");
  if (pack) return shopPackMeaning(pack.packId);
  if (gifts.some((gift) => gift.kind === "seal")) return "final-seal";
  return gifts.some((gift) => gift.kind === "bunker") ? STARKNET_BUNKER_ICON : "fragment";
};

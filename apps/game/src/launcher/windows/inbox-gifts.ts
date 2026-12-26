import { useBunkerWaits } from "@/shell/cosmetics/starknet-bunker-ask";
import { useNewestNoteRead } from "@/shell/news/newest-note";
import { awaitsWallet } from "@/shell/value/season-reward";
import { type SeasonRewardState, useCurrentSeasonReward } from "@/shell/value/season-reward-context";

type OwedPrize = Exclude<SeasonRewardState, { status: "paid" }>;

export interface InboxGifts {
  prize: OwedPrize | null;
  isBunkerFree: boolean;
}

export const useInboxGifts = (): InboxGifts => {
  const reward = useCurrentSeasonReward();
  return { prize: reward && reward.status !== "paid" ? reward : null, isBunkerFree: useBunkerWaits() };
};

export const giftsToCollect = ({ prize, isBunkerFree }: InboxGifts): number =>
  Number(prize !== null && awaitsWallet(prize)) + Number(isBunkerFree);

export const useInboxCount = (): { gifts: number; news: number } => ({
  gifts: giftsToCollect(useInboxGifts()),
  news: Number(!useNewestNoteRead()),
});

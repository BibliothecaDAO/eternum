import { inboxReadLine, inboxReadUntil } from "@realms-world/identity";
import { useMemo } from "react";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useBunkerWaits } from "@/shell/cosmetics/starknet-bunker-ask";
import { useDirectory } from "@/shell/herald";
import { useNewestNoteRead } from "@/shell/news/newest-note";
import { useAccountHistory } from "@/shell/profile/account-history";
import { useAccountOpening } from "@/shell/standing-prompts";
import { awaitsWallet } from "@/shell/value/season-reward";
import {
  type SeasonRewardState,
  useCurrentSeasonReward,
  useIsSeasonRewardRead,
} from "@/shell/value/season-reward-context";
import { seeLine } from "@/ui/features/frontier/opening/opening-store";

import { type ReceivedRow, receivedRowsOf } from "./received-rows";
import { useReportedFailure } from "./service-failure";

export interface InboxGifts {
  prize: SeasonRewardState | null;
  isBunkerFree: boolean;
  received: readonly ReceivedRow[] | null;
  isAllRead: boolean;
  unread: (() => void) | null;
}

export interface ReadGifts {
  until: number;
  isFirstLook: boolean;
}

const FIRST_LOOK_BACK = 7 * 86_400;
const NOTHING: readonly ReceivedRow[] = [];

export const useInboxGifts = (): InboxGifts => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  const games = useDirectory().data?.games;
  const { data, error, refetch } = useAccountHistory(owner);
  useReportedFailure("gifts", error);
  const isPrizeRead = useIsSeasonRewardRead();
  const rows = useMemo(() => (data ? receivedRowsOf(data, games ?? []) : null), [data, games]);
  const received = owner === null ? NOTHING : rows;
  return {
    prize: useCurrentSeasonReward(),
    isBunkerFree: useBunkerWaits(),
    received,
    isAllRead: received !== null && isPrizeRead,
    unread: error ? () => void refetch() : null,
  };
};

export const useReadGifts = (): ReadGifts | null => {
  const seen = useAccountOpening()?.seen;
  return useMemo(() => {
    if (!seen) return null;
    const until = inboxReadUntil(seen);
    return { until: until ?? Date.now() / 1000 - FIRST_LOOK_BACK, isFirstLook: until === null };
  }, [seen]);
};

export const markGiftsRead = (gifts: InboxGifts): void =>
  void seeLine(inboxReadLine(Math.max(0, ...receivedAt(gifts))));

export const unreadGifts = (gifts: InboxGifts, read: ReadGifts | null): number =>
  read === null ? 0 : receivedAt(gifts).filter((at) => at > read.until).length;

const receivedAt = ({ prize, received }: InboxGifts): number[] => [
  ...(received ?? NOTHING).map(({ at }) => at),
  ...(prize?.status === "paid" && prize.paidAt !== null ? [prize.paidAt] : []),
];

const giftsToCollect = ({ prize, isBunkerFree }: InboxGifts): number =>
  Number(prize !== null && awaitsWallet(prize)) + Number(isBunkerFree);

export const useInboxCount = (): { gifts: number; news: number } => {
  const gifts = useInboxGifts();
  const read = useReadGifts();
  return { gifts: giftsToCollect(gifts) + unreadGifts(gifts, read), news: Number(!useNewestNoteRead()) };
};

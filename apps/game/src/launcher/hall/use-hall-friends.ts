import type { InvitedFriendState } from "@realms-world/identity";

import { useInvitedFriends, useShareTally } from "@/shell/share/own-shares";
import type { Rank } from "@/three/ui/parts/ranked-face";
import { words } from "@/ui/design-system/kit/words";
import { useChatPeople } from "@/ui/features/social/realtime-chat/hooks/use-chat-people";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";

import { useSeasonRanks } from "../season-ranks";
import { useChatWith } from "../windows/launcher-chat";
import { useReportedFailure } from "../windows/service-failure";

export interface HallFriend {
  key: string;
  name: string;
  portraitUrl: string | null;
  gloryRank: Rank | undefined;
  isOnline: boolean;
  state: InvitedFriendState;
  chat: () => void;
}

export interface HallFriendsView {
  friends: readonly HallFriend[] | null;
  earned: string | null;
  isLeader: boolean;
  retry: (() => void) | null;
}

export const useHallFriends = (): HallFriendsView => {
  const read = useInvitedFriends();
  const tally = useShareTally();
  const onlinePlayers = useRealtimeChatSelector((state) => state.onlinePlayers);
  const chatWith = useChatWith();
  const { accountOf, portraitOf } = useChatPeople();
  const rankOf = useSeasonRanks();
  useReportedFailure("friends", read.error);
  const friends =
    read.data?.friends.map(
      (friend): HallFriend => ({
        key: String(friend.id),
        name: friend.name ?? words.referrals.unnamed,
        portraitUrl: portraitOf(friend.realmsId),
        gloryRank: rankOf(accountOf(friend.realmsId)),
        isOnline: friend.realmsId in onlinePlayers,
        state: friend.state,
        chat: () => chatWith(friend.realmsId),
      }),
    ) ?? null;
  return {
    friends: friends?.toSorted((left, right) => Number(right.isOnline) - Number(left.isOnline)) ?? null,
    earned: tally && tally.friendsPaid > 0 ? words.referrals.earned(tally.fragmentsEarned, tally.friendsPaid) : null,
    isLeader: Boolean(read.data?.leader),
    retry: read.isError ? () => void read.refetch() : null,
  };
};

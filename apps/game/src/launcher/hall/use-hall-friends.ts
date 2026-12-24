import type { InvitedFriendState } from "@realms-world/identity";
import { useNavigate } from "react-router-dom";

import { useCopy } from "@/hooks/use-copy";
import { type GiftedSealCode, useGiftedSealCodes } from "@/shell/play/gifted-seal-codes";
import { useInvitedFriends, useShareTally } from "@/shell/share/own-shares";
import type { Rank } from "@/three/ui/parts/ranked-face";
import { words } from "@/ui/design-system/kit/words";
import { useChatPeople } from "@/ui/features/social/realtime-chat/hooks/use-chat-people";
import {
  useRealtimeChatActions,
  useRealtimeChatSelector,
} from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { CHAT_PATH } from "@bibliothecadao/notifications";

import { useSeasonRanks } from "../season-ranks";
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
  online: number;
  earned: string | null;
  leader: { codes: readonly GiftedSealCode[]; copying: ReturnType<typeof useCopy<string>> } | null;
  retry: (() => void) | null;
}

export const useHallFriends = (owner: string): HallFriendsView => {
  const navigate = useNavigate();
  const read = useInvitedFriends();
  const tally = useShareTally();
  const gifts = useGiftedSealCodes(owner).data?.gifts ?? [];
  const copying = useCopy<string>();
  const leader = read.data?.leader ?? null;
  const onlinePlayers = useRealtimeChatSelector((state) => state.onlinePlayers);
  const { openConversation } = useRealtimeChatActions();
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
        chat: () => {
          openConversation(friend.realmsId);
          navigate(CHAT_PATH);
        },
      }),
    ) ?? null;
  return {
    friends: friends?.toSorted((left, right) => Number(right.isOnline) - Number(left.isOnline)) ?? null,
    online: friends?.filter(({ isOnline }) => isOnline).length ?? 0,
    earned: tally && tally.friendsPaid > 0 ? words.referrals.earned(tally.fragmentsEarned, tally.friendsPaid) : null,
    leader: leader && { codes: gifts.filter(({ eventId }) => leader.codes.includes(eventId)), copying },
    retry: read.isError ? () => void read.refetch() : null,
  };
};

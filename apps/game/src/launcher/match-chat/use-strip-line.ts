import type { AspectId } from "@bibliothecadao/types";

import type { IdentitySessionStatus } from "@/hooks/context/identity-session";
import { words } from "@/ui/design-system/kit/words";
import { useChatPlaceReader, useChatPlayerAspect } from "@/ui/features/social/realtime-chat/hooks/chat-map";
import { useChatPeople } from "@/ui/features/social/realtime-chat/hooks/use-chat-people";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { messageWords, placeOf } from "@/ui/features/social/realtime-chat/model/place";
import type { RealtimeChatState } from "@/ui/features/social/realtime-chat/model/types";

export interface StripLine {
  from?: { name: string; aspect: AspectId | null };
  said: string;
}

export const useStripLine = (zoneId: string, status: IdentitySessionStatus): StripLine => {
  const reading = useRealtimeChatSelector((state) => roomReading(state, zoneId));
  const last = useRealtimeChatSelector((state) => lastHeard(state, zoneId));
  const people = useChatPeople();
  const aspectOf = useChatPlayerAspect();
  const readPlace = useChatPlaceReader();
  if (status === "loading") return { said: words.chat.loadingChat };
  if (status === "anonymous") return { said: words.chat.signInToChat };
  if (!last) return { said: reading };
  const { sender, content, metadata } = last;
  const place = placeOf(metadata);
  return {
    from: { name: people.nameOf(sender.playerId, sender.displayName), aspect: aspectOf(sender.playerId) },
    said: messageWords(content, place?.name ?? null, place && readPlace(place).name),
  };
};

const lastHeard = ({ worldZones, blockList }: RealtimeChatState, zoneId: string) =>
  blockList && worldZones[zoneId]?.messages.findLast((message) => !blockList.blocked.includes(message.sender.playerId));

const roomReading = (state: RealtimeChatState, zoneId: string): string => {
  const zone = state.worldZones[zoneId];
  if (state.connectionStatus === "error" || zone?.historyError || isShutOut(state, zoneId))
    return words.chat.unavailable;
  const isRead = zone?.lastFetchedCursor !== undefined && (state.blockList !== null || !zone.messages.length);
  return isRead ? words.chat.noMessages : words.chat.loadingChat;
};

const isShutOut = (
  { connectionStatus, joinedZoneIds, grantedRooms, leftZoneIds }: RealtimeChatState,
  zoneId: string,
): boolean =>
  connectionStatus === "connected" &&
  !joinedZoneIds.includes(zoneId) &&
  (!grantedRooms.includes(zoneId) || leftZoneIds.includes(zoneId));

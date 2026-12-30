import { useChatPlayerAspect, useChatPlayerSeal } from "@/ui/features/social/realtime-chat/hooks/chat-map";
import { useChatPeople } from "@/ui/features/social/realtime-chat/hooks/use-chat-people";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";

import { useSeasonRanks } from "../season-ranks";
import type { ChatPlayer } from "./chat-lines";

export type ReadPlayer = (id: string, said?: string | null) => ChatPlayer;

export const useChatPlayers = (): ReadPlayer => {
  const people = useChatPeople();
  const aspectOf = useChatPlayerAspect();
  const sealOf = useChatPlayerSeal();
  const rankOf = useSeasonRanks();
  const online = useRealtimeChatSelector((state) => state.onlinePlayers);
  return (id, said) => ({
    id,
    name: people.nameOf(id, said ?? online[id]?.displayName),
    portraitUrl: people.portraitOf(id),
    aspect: aspectOf(id),
    sealed: sealOf(id),
    gloryRank: rankOf(people.accountOf(id)),
  });
};

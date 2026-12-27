import { useEffect } from "react";

import { useChatAccountOf } from "./use-chat-people";
import { useRealtimeChatSelector } from "./use-realtime-chat";

export const useChatPlayersKnown = (): void => {
  const accountOf = useChatAccountOf();
  const rooms = useRealtimeChatSelector((state) => state.worldZones);
  const online = useRealtimeChatSelector((state) => state.onlinePlayers);
  useEffect(() => {
    const messages = Object.values(rooms).flatMap((room) => room.messages);
    const players = [...new Set([...messages.map(({ sender }) => sender.playerId), ...Object.keys(online)])];
    let next: ReturnType<typeof setTimeout> | undefined;
    const workOutFrom = (index: number) => {
      if (index === players.length) return;
      next = setTimeout(() => {
        accountOf(players[index]!);
        workOutFrom(index + 1);
      });
    };
    workOutFrom(0);
    return () => clearTimeout(next);
  }, [accountOf, rooms, online]);
};

import { useEffect, useMemo } from "react";

import { getGameModeId } from "@/config/game-modes";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { getActiveGame } from "@/runtime/world";
import { useAppChatPlace } from "@/shell/chat/app-chat-place";
import { configManager } from "@bibliothecadao/eternum";

import { useGrantedRooms } from "./hooks/use-granted-rooms";
import { useRealtimeChatSelector } from "./hooks/use-realtime-chat";
import { chatRooms, gameAspectRooms } from "./model/chat-rooms";

export const gameChatZoneId = (chainId: string, gameId: number) => `game:0x${BigInt(chainId).toString(16)}:${gameId}`;

export const useGameChatRoom = () => {
  const { status } = useIdentitySession();
  const game = getActiveGame();
  const gameZoneId = game ? gameChatZoneId(game.chainId, configManager.getActiveGameId()) : "";
  const granted = useGrantedRooms();
  const rooms = useMemo(
    () => [
      ...(game ? gameAspectRooms(granted, { chainId: game.chainId, gameId: configManager.getActiveGameId() }) : []),
      ...chatRooms(game ? { zoneId: gameZoneId, mode: getGameModeId() } : null),
    ],
    [game, gameZoneId, granted],
  );
  const zoneId = useRealtimeChatSelector((state) =>
    rooms.some((room) => room.zoneId === state.activeZoneId) ? state.activeZoneId! : rooms[0]!.zoneId,
  );
  return { status, rooms, zoneId };
};

export const GameChatRooms = () => {
  const { rooms } = useGameChatRoom();
  useEffect(() => {
    useAppChatPlace.setState({ matchRooms: rooms.map(({ zoneId }) => zoneId) });
    return () => useAppChatPlace.setState({ matchRooms: null });
  }, [rooms]);
  const client = useRealtimeChatSelector((state) => state.client);
  useEffect(() => {
    client?.askRoomsAgain();
  }, [client]);
  return null;
};

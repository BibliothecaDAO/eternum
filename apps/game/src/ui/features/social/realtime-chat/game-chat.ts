import { useMemo } from "react";

import { getGameModeId } from "@/config/game-modes";
import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { chatAlertOpening, useChatAlertPresses } from "@/pwa/chat-alert-press";
import { usePushDeviceId } from "@/pwa/use-push-device-id";
import { getActiveGame } from "@/runtime/world";
import { configManager } from "@bibliothecadao/eternum";
import { GLOBAL_CHAT_CHANNEL_ID } from "@bibliothecadao/types";

import { useGrantedRooms } from "./hooks/use-granted-rooms";
import { useRealtimeChatInitializer, useRealtimeChatSelector } from "./hooks/use-realtime-chat";
import { useSeenRoom } from "./hooks/use-seen-room";
import { chatRooms, gameAspectRooms } from "./model/chat-rooms";
import type { InitializeRealtimeClientParams } from "./model/types";

export const gameChatZoneId = (chainId: string, gameId: number) => `game:0x${BigInt(chainId).toString(16)}:${gameId}`;

export const useGameChatRoom = () => {
  const { status } = useIdentitySession();
  const signedIn = status === "signed-in";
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
    rooms.some((room) => room.zoneId === state.activeZoneId) ? state.activeZoneId! : GLOBAL_CHAT_CHANNEL_ID,
  );
  const initializer = useMemo<InitializeRealtimeClientParams | null>(
    () => (signedIn ? { baseUrl: window.location.origin, rooms: rooms.map((room) => room.zoneId) } : null),
    [signedIn, rooms],
  );
  return { status, rooms, zoneId, initializer };
};

export function GameChatConnection() {
  const { initializer } = useGameChatRoom();
  useRealtimeChatInitializer(initializer);
  const identity = useIdentitySession();
  useSeenRoom(usePushDeviceId(identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null));
  const openAlert = useRealtimeChatSelector((state) => state.actions.openAlert);
  useChatAlertPresses((press) => {
    const opening = chatAlertOpening(press);
    if (!("page" in opening)) openAlert(opening);
  });
  return null;
}

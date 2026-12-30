import { CHAT_PATH } from "@bibliothecadao/notifications";
import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { chatAlertOpening, useChatAlertPresses } from "@/pwa/chat-alert-press";
import { usePushDeviceId } from "@/pwa/use-push-device-id";
import { useChatPlayersKnown } from "@/ui/features/social/realtime-chat/hooks/use-chat-players-known";
import { useChatRevealed } from "@/ui/features/social/realtime-chat/hooks/use-chat-revealed";
import {
  useRealtimeChatInitializer,
  useRealtimeChatSelector,
} from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { useReconnectOnReturn } from "@/ui/features/social/realtime-chat/hooks/use-reconnect-on-return";
import { useSeenRoom } from "@/ui/features/social/realtime-chat/hooks/use-seen-room";

import { useAppChatPlace, useAppChatRooms } from "./app-chat-place";

export const ChatConnection = () => {
  const identity = useIdentitySession();
  if (identity.status !== "signed-in") return null;
  const { realmsId } = identity.session.user;
  return <PlayerChat key={realmsId} playerId={realmsId} />;
};

const PlayerChat = ({ playerId }: { playerId: string }) => {
  const isInMatch = useAppChatPlace((state) => state.matchRooms !== null);
  const rooms = useRoomsHere();
  useRealtimeChatInitializer(useMemo(() => ({ baseUrl: window.location.origin, playerId, rooms }), [playerId, rooms]));
  useReconnectOnReturn();
  useSeenRoom(usePushDeviceId(playerId));
  useChatPlayersKnown();
  const navigate = useNavigate();
  const { openAlert, setShellOpen } = useRealtimeChatSelector((state) => state.actions);
  useChatAlertPresses((press) => {
    const opening = chatAlertOpening(press);
    if (!("page" in opening)) openAlert(opening);
    else if (!isInMatch) navigate(opening.page);
  });
  useChatRevealed(() => {
    if (!isInMatch && useAppChatPlace.getState().shown === 0) navigate(CHAT_PATH);
  });
  const isShown = useAppChatPlace((state) => state.shown > 0);
  useEffect(() => {
    if (!isInMatch) setShellOpen(isShown);
  }, [setShellOpen, isShown, isInMatch]);
  return null;
};

const useRoomsHere = (): string[] => {
  const matchRooms = useAppChatPlace((state) => state.matchRooms);
  const appRooms = useAppChatRooms();
  return useMemo(() => [...(matchRooms ?? appRooms.map(({ zoneId }) => zoneId))], [matchRooms, appRooms]);
};

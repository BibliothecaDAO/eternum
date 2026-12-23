import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";

import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { chatAlertOpening, useChatAlertPresses } from "@/pwa/chat-alert-press";
import { usePushDeviceId } from "@/pwa/use-push-device-id";
import { useChatRevealed } from "@/ui/features/social/realtime-chat/hooks/use-chat-revealed";
import { CHAT_PATH } from "@bibliothecadao/notifications";
import {
  useRealtimeChatInitializer,
  useRealtimeChatSelector,
} from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { useSeenRoom } from "@/ui/features/social/realtime-chat/hooks/use-seen-room";

import { useAppChatPlace, useAppChatRooms } from "./app-chat-place";

/**
 * The app's one chat connection, while a player is signed in: the same chat as a game's (one implementation), on the
 * app's origin, its rooms moving with the player (a lobby's room joins on the lobby's page) on the one connection.
 */
export const AppChatConnection = () => {
  const rooms = useAppChatRooms();
  const config = useMemo(() => ({ baseUrl: window.location.origin, rooms: rooms.map((room) => room.zoneId) }), [rooms]);
  useRealtimeChatInitializer(config);
  const identity = useIdentitySession();
  useSeenRoom(usePushDeviceId(identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null));
  const navigate = useNavigate();
  const openAlert = useRealtimeChatSelector((state) => state.actions.openAlert);
  useChatAlertPresses((press) => {
    const opening = chatAlertOpening(press);
    if (!("page" in opening)) return openAlert(opening);
    navigate(opening.page);
  });
  useChatRevealed(() => {
    if (useAppChatPlace.getState().shown === 0) navigate(CHAT_PATH);
  });
  const shown = useAppChatPlace((state) => state.shown > 0);
  const setShellOpen = useRealtimeChatSelector((state) => state.actions.setShellOpen);
  useEffect(() => {
    setShellOpen(shown);
  }, [setShellOpen, shown]);
  return null;
};

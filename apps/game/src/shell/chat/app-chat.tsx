import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";

import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { chatAlertOpening, useChatAlertPresses } from "@/pwa/chat-alert-press";
import { usePushDeviceId } from "@/pwa/use-push-device-id";
import { useChatRevealed } from "@/ui/features/social/realtime-chat/hooks/use-chat-revealed";
import { CHAT_PATH } from "@bibliothecadao/notifications";
import { layoutNow } from "../frame/layout";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { AppButton, AppSkeleton } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";
import { RealtimeChatShell, useRealtimeChatInitializer, useRealtimeChatSelector } from "@/ui/features/social";
import { useSeenRoom } from "@/ui/features/social/realtime-chat/hooks/use-seen-room";
import { ChatDock, useChatStrip } from "@/ui/features/social/realtime-chat/ui/chat-dock";
import { GLOBAL_CHAT_CHANNEL_ID } from "@bibliothecadao/types";

import { useRequestSignIn } from "../sign-in/connect";
import {
  useAppChatPane,
  useAppChatPlace,
  useAppChatRooms,
  useChatOnPage,
  useChatPage,
  useChatShown,
} from "./app-chat-place";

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
    if (useAppChatPlace.getState().pages > 0) return;
    if (layoutNow() === "desktop") useAppChatPlace.setState({ paneOpen: true });
    else navigate(CHAT_PATH);
  });
  // Chat is open while any chat is drawn, whichever went first: a page's and the pane's never answer for each other.
  const shown = useAppChatPlace((state) => state.shown > 0);
  const setShellOpen = useRealtimeChatSelector((state) => state.actions.setShellOpen);
  useEffect(() => {
    setShellOpen(shown);
  }, [setShellOpen, shown]);
  return null;
};

/**
 * The chat drawn in the app: the one chat shell in the app's colours ([data-hud-mode="app"]), read while it shows.
 * Signed out, the way into sign-in.
 */
const AppChatView = ({ className }: { className?: string }) => {
  const identity = useIdentitySession();
  const requestSignIn = useRequestSignIn();
  const rooms = useAppChatRooms();
  useChatShown();
  return (
    <div data-hud-mode="app" className={cn("flex min-h-0 flex-col", className)}>
      {identity.status === "loading" ? (
        <div className="flex flex-1 flex-col justify-center p-4">
          <AppSkeleton rows={5} />
        </div>
      ) : identity.status === "signed-in" ? (
        <RealtimeChatShell rooms={rooms} className="min-h-0 flex-1" />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4">
          <p className="text-app-body text-app-muted">{words.chat.signInToChat}</p>
          <AppButton kind="primary" onClick={() => requestSignIn()}>
            {words.app.connect}
          </AppButton>
        </div>
      )}
    </div>
  );
};

export const AppChatPage = () => {
  useChatPage();
  return <AppChatView className="h-full" />;
};

export const AppChatDock = () => {
  const { status } = useIdentitySession();
  const requestSignIn = useRequestSignIn();
  const { open, setOpen } = useAppChatPane();
  const onPage = useChatOnPage();
  const rooms = useAppChatRooms();
  const zoneId = useRealtimeChatSelector((state) =>
    rooms.some((room) => room.zoneId === state.activeZoneId) ? state.activeZoneId! : GLOBAL_CHAT_CHANNEL_ID,
  );
  const { stripLine, unread } = useChatStrip({
    zoneId,
    identityStatus: status,
    readPlace: (place) => place.name,
  });
  if (onPage) return null;
  return (
    <div data-band="dock" className="relative z-40 flex h-14 shrink-0 items-end justify-end px-4 pb-3">
      <div className="w-hud-frontier-rail">
        <ChatDock
          open={open}
          onOpenChange={setOpen}
          identityStatus={status}
          onSignIn={() => requestSignIn()}
          stripLine={stripLine}
          unread={unread}
        >
          <AppChatView className="flex-1" />
        </ChatDock>
      </div>
    </div>
  );
};

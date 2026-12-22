import { useEffect } from "react";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useAppChatRooms, useChatPage, useChatShown } from "@/shell/chat/app-chat-place";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { button, emptyState, loadingRows } from "@/three/ui/ui-kit";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatActions } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { useShownPlace } from "@/ui/features/social/realtime-chat/hooks/use-shown-place";

import { ConversationWindow } from "./conversation-window";
import { MessagesWindow } from "./messages-window";
import { RoomWindow } from "./room-window";
import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

export const ChatWindow = ({ onClose }: { onClose: () => void }) => {
  const { status } = useIdentitySession();
  return status === "signed-in" ? <PlayerChat onClose={onClose} /> : <VisitorChat status={status} onClose={onClose} />;
};

const PlayerChat = ({ onClose }: { onClose: () => void }) => {
  const rooms = useAppChatRooms();
  const { showRoom, showMessages } = useRealtimeChatActions();
  const { view, zoneId, conversation, strayRoom } = useShownPlace(rooms);
  useChatPage();
  useChatShown();
  useEffect(() => {
    if (strayRoom && rooms[0]) showRoom(rooms[0].zoneId);
  }, [showRoom, rooms, strayRoom]);

  if (conversation) return <ConversationWindow key={conversation} threadId={conversation} onClose={showMessages} />;
  const room = view.kind === "room" && rooms.find((each) => each.zoneId === zoneId);
  if (room) return <RoomWindow key={room.zoneId} room={room} rooms={rooms} onClose={onClose} />;
  return <MessagesWindow rooms={rooms} onClose={onClose} />;
};

const VisitorChat = ({ status, onClose }: { status: "loading" | "anonymous"; onClose: () => void }) => {
  const signIn = useRequestSignIn();
  useSmallWindow(
    smallWindow({
      title: words.chat.chat,
      close: onClose,
      body: () => [
        status === "loading"
          ? loadingRows(words.chat.loadingChat)
          : emptyState(
              iconUrl("chat"),
              words.chat.signInToChat,
              button(words.app.signIn, () => signIn(), { kind: "primary" }),
            ),
      ],
    }),
  );
  return null;
};

import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useEffect } from "react";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useAppChatRooms, useChatShown } from "@/shell/chat/app-chat-place";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { windowKit } from "@/three/game-ui/window-kit";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatActions } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { useShownPlace } from "@/ui/features/social/realtime-chat/hooks/use-shown-place";
import type { ChatRoom } from "@/ui/features/social/realtime-chat/model/chat-rooms";

import { ChatPlace } from "./chat-frame";
import { ConversationWindow } from "./conversation-window";
import { MessagesWindow } from "./messages-window";
import { RoomWindow } from "./room-window";

interface ChatWindowProps {
  rooms: readonly ChatRoom[];
  onClose: () => void;
}

export const AppChatWindow = ({ onClose }: { onClose: () => void }) => {
  useChatShown();
  return <ChatWindow rooms={useAppChatRooms()} onClose={onClose} />;
};

export const ChatWindow = ({ rooms, onClose }: ChatWindowProps) => {
  const { status } = useIdentitySession();
  if (status !== "signed-in") return <VisitorChat status={status} onClose={onClose} />;
  return <PlayerChat rooms={rooms} onClose={onClose} />;
};

const PlayerChat = ({ rooms, onClose }: ChatWindowProps) => {
  const { showRoom, showMessages } = useRealtimeChatActions();
  const { view, zoneId, conversation, strayRoom } = useShownPlace(rooms);
  useEffect(() => {
    if (strayRoom && rooms[0]) showRoom(rooms[0].zoneId);
  }, [showRoom, rooms, strayRoom]);

  if (conversation)
    return <ConversationWindow key={conversation} threadId={conversation} rooms={rooms} onClose={showMessages} />;
  const room = view.kind === "room" && rooms.find((each) => each.zoneId === zoneId);
  if (room) return <RoomWindow key={room.zoneId} room={room} rooms={rooms} onClose={onClose} />;
  return <MessagesWindow rooms={rooms} onClose={onClose} />;
};

const VisitorChat = ({ status, onClose }: { status: "loading" | "anonymous"; onClose: () => void }) => {
  const signIn = useRequestSignIn();
  const list = [
    status === "loading"
      ? windowKit().loadingRows(words.chat.loadingChat)
      : windowKit().emptyState(
          iconUrl("chat"),
          words.chat.signInToChat,
          windowKit().button(words.app.signIn, () => signIn(), { kind: "send" }),
        ),
  ];
  return (
    <ChatPlace content={{ title: words.chat.chat, close: onClose, list: () => list, isEmpty: true, foot: () => [] }} />
  );
};

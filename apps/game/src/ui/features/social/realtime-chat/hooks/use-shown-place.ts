import type { ChatRoom } from "../model/chat-rooms";
import { threadShown } from "../model/direct-unread";
import { useRealtimeChatSelector } from "./use-realtime-chat";

export const MESSAGES_TAB = "messages";

export const useShownPlace = (rooms: readonly ChatRoom[]) => {
  const view = useRealtimeChatSelector((state) => state.view);
  const conversation = useRealtimeChatSelector((state) =>
    state.view.kind === "conversation" && threadShown(state, state.view.threadId) ? state.view.threadId : null,
  );
  const isConnected = useRealtimeChatSelector((state) => state.connectionStatus === "connected");
  const isUnknownRoom = view.kind === "room" && !rooms.some((room) => room.zoneId === view.zoneId);
  const zoneId = view.kind === "room" && !isUnknownRoom ? view.zoneId : rooms[0]?.zoneId;
  const tab = view.kind === "room" ? (zoneId ?? MESSAGES_TAB) : MESSAGES_TAB;
  return { view, zoneId, tab, conversation, strayRoom: isUnknownRoom && isConnected };
};

import { useEffect, useMemo } from "react";
import { create } from "zustand";

import { useGrantedRooms } from "@/ui/features/social/realtime-chat/hooks/use-granted-rooms";
import { type ChatRoom, GLOBAL_ROOM, newestAspectRoom } from "@/ui/features/social/realtime-chat/model/chat-rooms";

/** Where the app's chat stands. */
type AppChatPlace = {
  /** How many pages draw the chat themselves now (Chat's own page, a lobby's): while one does, there is no pane. */
  pages: number;
  /** How many chats are drawn now, a page's or the pane: chat is open, the room it shows read, while one is. */
  shown: number;
  /** Whether the desktop's pane is open. */
  paneOpen: boolean;
};

export const useAppChatPlace = create<AppChatPlace>(() => ({ pages: 0, shown: 0, paneOpen: false }));

export const useAppChatRooms = (): ChatRoom[] => {
  const granted = useGrantedRooms();
  return useMemo(() => [...newestAspectRoom(granted), GLOBAL_ROOM], [granted]);
};

/** Whether the page draws the chat itself (Chat's page, a lobby's), so no pane stands over it. */
export const useChatOnPage = () => useAppChatPlace((state) => state.pages > 0);

export const useChatPage = () =>
  useEffect(() => {
    useAppChatPlace.setState((state) => ({ pages: state.pages + 1, paneOpen: false }));
    return () => useAppChatPlace.setState((state) => ({ pages: state.pages - 1 }));
  }, []);

/** One chat drawn, while it stands. */
export const useChatShown = () =>
  useEffect(() => {
    useAppChatPlace.setState((state) => ({ shown: state.shown + 1 }));
    return () => useAppChatPlace.setState((state) => ({ shown: state.shown - 1 }));
  }, []);

export const useAppChatPane = () => {
  const open = useAppChatPlace((state) => state.paneOpen);
  return { open, setOpen: (paneOpen: boolean) => useAppChatPlace.setState({ paneOpen }) };
};

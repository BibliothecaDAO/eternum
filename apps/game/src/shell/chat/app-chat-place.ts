import { useEffect, useMemo } from "react";
import { create } from "zustand";

import { useGrantedRooms } from "@/ui/features/social/realtime-chat/hooks/use-granted-rooms";
import { type ChatRoom, GLOBAL_ROOM, newestAspectRoom } from "@/ui/features/social/realtime-chat/model/chat-rooms";

export const useAppChatPlace = create<{ shown: number }>(() => ({ shown: 0 }));

export const useAppChatRooms = (): ChatRoom[] => {
  const granted = useGrantedRooms();
  return useMemo(() => [...newestAspectRoom(granted), GLOBAL_ROOM], [granted]);
};

/** One chat drawn, while it stands. */
export const useChatShown = () =>
  useEffect(() => {
    useAppChatPlace.setState((state) => ({ shown: state.shown + 1 }));
    return () => useAppChatPlace.setState((state) => ({ shown: state.shown - 1 }));
  }, []);

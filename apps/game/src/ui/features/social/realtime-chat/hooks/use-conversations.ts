import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";

import { threadShown, threadUnread } from "../model/direct-unread";
import type { DirectMessage } from "../model/types";
import { useRealtimeChatSelector } from "./use-realtime-chat";

interface Conversation {
  other: string;
  last: DirectMessage;
  unreadCount: number;
}

const NO_ONE: readonly string[] = [];

export const useConversations = (): { conversations: Conversation[]; muted: readonly string[]; known: boolean } => {
  const self = useRealtimeChatSelector((state) => state.identity?.playerId);
  const threads = useRealtimeChatSelector((state) => state.dmThreads);
  const unread = useRealtimeChatSelector(
    useShallow((state) => Object.fromEntries(Object.keys(state.dmThreads).map((id) => [id, threadUnread(state, id)]))),
  );
  const shownIds = useRealtimeChatSelector(
    useShallow((state) => Object.keys(state.dmThreads).filter((id) => threadShown(state, id))),
  );
  const known = useRealtimeChatSelector((state) => state.blockList !== null);
  const muted = useRealtimeChatSelector((state) => state.blockList?.blocked) ?? NO_ONE;
  const conversations = useMemo(
    () =>
      Object.values(threads)
        .filter(({ thread }) => shownIds.includes(thread.id))
        .flatMap(({ thread, messages }) => {
          const last = messages.at(-1);
          const other = thread.participants.find((participant) => participant !== self);
          return last && other ? [{ other, last, unreadCount: unread[thread.id] ?? 0 }] : [];
        })
        .toSorted((a, b) => Date.parse(String(b.last.createdAt)) - Date.parse(String(a.last.createdAt))),
    [threads, self, unread, shownIds],
  );
  return { conversations, muted, known };
};

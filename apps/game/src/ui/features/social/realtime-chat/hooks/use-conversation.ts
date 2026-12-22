import { useEffect } from "react";

import { receiptDue } from "../model/direct-unread";
import { nextHistoryCursor } from "../model/store";
import type { DirectMessage } from "../model/types";
import {
  useDirectMessageControls,
  useDirectThread,
  useRealtimeChatSelector,
  useRealtimeTypingIndicators,
} from "./use-realtime-chat";

const NO_MESSAGES: DirectMessage[] = [];

export const useConversation = (threadId: string) => {
  const { thread } = useDirectThread(threadId);
  const self = useRealtimeChatSelector((state) => state.identity?.playerId);
  const typingIndicators = useRealtimeTypingIndicators();
  const participants = thread?.thread.participants;
  const other = participants?.find((participant) => participant !== self) ?? participants?.[0];
  const { sendMessage, loadHistory, markAsRead } = useDirectMessageControls(threadId, other);

  const due = useRealtimeChatSelector((state) => receiptDue(state, threadId)?.id);
  useEffect(() => {
    if (due) markAsRead();
  }, [markAsRead, due]);

  return {
    thread,
    messages: thread?.messages ?? NO_MESSAGES,
    self,
    other,
    typing: Object.values(typingIndicators).filter((each) => each.threadId === threadId && each.isTyping).length,
    olderCursor: nextHistoryCursor(thread),
    sendMessage,
    loadHistory,
  };
};

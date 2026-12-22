import { useState } from "react";

import type { UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { useChatPeople } from "@/ui/features/social/realtime-chat/hooks/use-chat-people";
import { useConversation } from "@/ui/features/social/realtime-chat/hooks/use-conversation";
import { useMute } from "@/ui/features/social/realtime-chat/hooks/use-mute";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { computeDateSeparators, startsRun } from "@/ui/features/social/realtime-chat/model/message-grouping";
import { placeOf } from "@/ui/features/social/realtime-chat/model/place";
import { replyMetadata, replyOf } from "@/ui/features/social/realtime-chat/model/reply";
import type { DirectMessage } from "@/ui/features/social/realtime-chat/model/types";

import { chatLine, chatWindow, historyFailure } from "./chat-frame";
import { type ChatLine, chatLines, type ChatPlayer, sentAt } from "./chat-lines";
import { useComposer } from "./use-composer";
import { useLinkQuestion } from "./use-link-question";
import { useSmallWindow } from "./window-slot";

export const ConversationWindow = ({ threadId, onClose }: { threadId: string; onClose: () => void }) => {
  const chat = useConversation(threadId);
  const online = useRealtimeChatSelector((state) => state.onlinePlayers);
  const people = useChatPeople();
  const links = useLinkQuestion();
  const mute = useMute(chat.other ?? "");
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [answeredId, setAnsweredId] = useState<string | null>(null);

  const playerOf = (id: string): ChatPlayer => ({
    id,
    name: people.nameOf(id, online[id]?.displayName),
    portraitUrl: people.portraitOf(id),
  });
  const otherName = chat.other ? playerOf(chat.other).name : "";
  const answered = chat.messages.find((message) => message.id === answeredId);

  const composer = useComposer({
    to: otherName,
    names: [],
    disabled: !chat.other,
    answered: answered ? { id: answered.id, name: playerOf(answered.senderId).name, content: answered.content } : null,
    forgetAnswered: () => setAnsweredId(null),
    send: (content) =>
      chat.sendMessage(
        content,
        answered && replyMetadata({ id: answered.id, playerId: answered.senderId, content: answered.content }),
      ),
  });

  const list = (): UiChildren => {
    if (!chat.thread) return [chatLine(words.chat.loading)];
    const { historyError, isFetchingHistory, lastFetchedCursor } = chat.thread;
    const isEmpty = chat.messages.length === 0 && !isFetchingHistory && !historyError;
    return [
      historyError && historyFailure(historyError, () => void chat.loadHistory(lastFetchedCursor ?? undefined)),
      isFetchingHistory && chatLine(words.chat.loadingOlder),
      isEmpty && chatLine(words.chat.noMessages),
      ...chatLines({
        lines: conversationLines(chat.messages, playerOf),
        names: [],
        me: null,
        opened: openedId,
        open: (id) => setOpenedId((now) => (now === id ? null : id)),
        actionsOf: ({ id, senderId }) => ({
          mute: senderId === chat.other ? mute : undefined,
          reply: () => {
            setAnsweredId(id);
            setOpenedId(null);
          },
        }),
        openLink: links.open,
      }),
    ];
  };

  const foot = (): UiChildren => [chat.typing > 0 && chatLine(words.chat.typing(chat.typing)), composer()];

  const { olderCursor, loadHistory } = chat;
  const latest = { nearOldest: olderCursor ? () => void loadHistory(olderCursor) : undefined };

  useSmallWindow(links.asked ?? chatWindow({ title: otherName, close: onClose, list: list(), latest, foot }));
  return null;
};

const conversationLines = (messages: readonly DirectMessage[], playerOf: (id: string) => ChatPlayer): ChatLine[] => {
  const days = computeDateSeparators([...messages]);
  return messages.map((message, index) => {
    const { id, senderId, content, createdAt, metadata } = message;
    const reply = replyOf(metadata);
    const starts = days.has(index) || startsRun(messages[index - 1], { senderId, createdAt, replies: reply !== null });
    return {
      id,
      senderId,
      day: days.get(index),
      from: starts ? { ...playerOf(senderId), time: sentAt(createdAt) } : undefined,
      quote: reply ? { name: playerOf(reply.playerId).name, excerpt: reply.excerpt } : undefined,
      content,
      place: placeOf(metadata),
      isMuted: false,
    };
  });
};

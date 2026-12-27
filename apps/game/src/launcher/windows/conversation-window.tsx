import { useState } from "react";

import type { UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { useChatPlaceReader } from "@/ui/features/social/realtime-chat/hooks/chat-map";
import { useConversation } from "@/ui/features/social/realtime-chat/hooks/use-conversation";
import { useMute } from "@/ui/features/social/realtime-chat/hooks/use-mute";
import { MESSAGES_TAB } from "@/ui/features/social/realtime-chat/hooks/use-shown-place";
import type { ChatRoom } from "@/ui/features/social/realtime-chat/model/chat-rooms";
import { computeDateSeparators, startsRun } from "@/ui/features/social/realtime-chat/model/message-grouping";
import { placeOf } from "@/ui/features/social/realtime-chat/model/place";
import { replyOf } from "@/ui/features/social/realtime-chat/model/reply";
import type { DirectMessage } from "@/ui/features/social/realtime-chat/model/types";

import { chatLine, ChatPlace, historyFailure, useChatTabs, useMessageCalls } from "./chat-frame";
import { type ChatLine, chatLines, playerName, sentAt } from "./chat-lines";
import { type ReadPlayer, useChatPlayers } from "./use-chat-players";
import { useComposer } from "./use-composer";
import { useLinkQuestion } from "./use-link-question";
import { useNewestLines } from "./use-newest-lines";

export const ConversationWindow = ({
  threadId,
  rooms,
  onClose,
}: {
  threadId: string;
  rooms: readonly ChatRoom[];
  onClose: () => void;
}) => {
  const chat = useConversation(threadId);
  const playerOf = useChatPlayers();
  const readPlace = useChatPlaceReader();
  const calls = useMessageCalls(chat.messages.at(-1)?.id);
  const links = useLinkQuestion();
  const tabs = useChatTabs(rooms, MESSAGES_TAB);
  const mute = useMute(chat.other ?? "");
  const { olderCursor, loadHistory } = chat;
  const loadOlder = olderCursor ? () => void loadHistory(olderCursor) : undefined;
  const drawn = useNewestLines(chat.messages, loadOlder, calls.showQuoted);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [answeredId, setAnsweredId] = useState<string | null>(null);

  const other = chat.other ? playerOf(chat.other) : null;
  const otherName = other?.name ?? "";
  const talksTo = other ? playerName(other) : undefined;
  const answered = chat.messages.find((message) => message.id === answeredId);

  const composer = useComposer({
    conversation: threadId,
    to: otherName,
    players: [],
    disabled: !chat.other,
    answered: answered
      ? {
          id: answered.id,
          playerId: answered.senderId,
          name: playerOf(answered.senderId).name,
          content: answered.content,
        }
      : null,
    forgetAnswered: () => setAnsweredId(null),
    send: chat.sendMessage,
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
        lines: conversationLines(chat.messages, drawn.first, playerOf),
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
        readPlace,
        ...calls,
        showQuoted: drawn.showQuoted,
      }),
    ];
  };

  const foot = (): UiChildren => [
    chat.typing > 0 && chatLine(words.chat.typing(chat.typing)),
    calls.jump,
    ...composer(),
  ];

  const latest = { nearOldest: drawn.nearOldest, moved: calls.moved };

  return (
    <ChatPlace asked={links.asked} content={{ title: otherName, close: onClose, tabs, talksTo, list, latest, foot }} />
  );
};

const conversationLines = (messages: readonly DirectMessage[], first: number, playerOf: ReadPlayer): ChatLine[] => {
  const days = computeDateSeparators([...messages]);
  return messages.flatMap((message, index) => {
    if (index < first) return [];
    const { id, senderId, content, createdAt, metadata } = message;
    const reply = replyOf(metadata);
    const starts = days.has(index) || startsRun(messages[index - 1], { senderId, createdAt, replies: reply !== null });
    return {
      id,
      senderId,
      day: days.get(index),
      from: starts ? { ...playerOf(senderId), time: sentAt(createdAt) } : undefined,
      quote: reply ? { ...playerOf(reply.playerId), id: reply.id, excerpt: reply.excerpt } : undefined,
      content,
      place: placeOf(metadata),
      isMuted: false,
    };
  });
};

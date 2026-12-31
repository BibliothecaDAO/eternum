import { formatDuration } from "@bibliothecadao/types";
import { useState } from "react";

import { windowKit } from "@/three/game-ui/window-kit";
import { text, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { useChatMap, useChatPlaceReader } from "@/ui/features/social/realtime-chat/hooks/chat-map";
import { useChatMentions } from "@/ui/features/social/realtime-chat/hooks/use-chat-mentions";
import {
  useRealtimeChatActions,
  useRealtimeChatSelector,
} from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { useRoomChat } from "@/ui/features/social/realtime-chat/hooks/use-room-chat";
import type { ChatRoom } from "@/ui/features/social/realtime-chat/model/chat-rooms";
import { computeDateSeparators, startsRun } from "@/ui/features/social/realtime-chat/model/message-grouping";
import { placeOf } from "@/ui/features/social/realtime-chat/model/place";
import { replyOf } from "@/ui/features/social/realtime-chat/model/reply";
import type { WorldChatMessage } from "@/ui/features/social/realtime-chat/model/types";
import { useMute } from "@/ui/features/social/realtime-chat/hooks/use-mute";

import { chatLine, ChatPlace, historyFailure, useChatTabs, useMessageCalls } from "./chat-frame";
import { type ChatLine, chatLines, type LineActions, sentAt } from "./chat-lines";
import { type ReadPlayer, useChatPlayers } from "./use-chat-players";
import { useComposer } from "./use-composer";
import { useLinkQuestion } from "./use-link-question";
import { useNewestLines } from "./use-newest-lines";

const REFUSALS = {
  get "rate-limited"() {
    return words.chat.rateLimited;
  },
  get refused() {
    return words.chat.refused;
  },
} as const;

export const RoomWindow = ({
  room,
  rooms,
  onClose,
}: {
  room: ChatRoom;
  rooms: readonly ChatRoom[];
  onClose: () => void;
}) => {
  const chat = useRoomChat(room.zoneId);
  const chatActions = useRealtimeChatActions();
  const self = useRealtimeChatSelector((state) => state.identity?.playerId);
  const playerOf = useChatPlayers();
  const map = useChatMap();
  const readPlace = useChatPlaceReader();
  const mentionable = useChatMentions(room.zoneId);
  const links = useLinkQuestion();
  const tabs = useChatTabs(rooms, room.zoneId);
  const calls = useMessageCalls(chat.messages.at(-1)?.id);
  const { olderCursor, loadHistory } = chat;
  const loadOlder = olderCursor ? () => void loadHistory(olderCursor) : undefined;
  const drawn = useNewestLines(chat.messages, loadOlder, calls.showQuoted);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [answeredId, setAnsweredId] = useState<string | null>(null);

  const messageOf = (id: string | null) => chat.messages.find((message) => message.id === id);
  const opened = messageOf(openedId);
  const answered = messageOf(answeredId);
  const mute = useMute(opened?.sender.playerId ?? "");

  const composer = useComposer({
    conversation: room.zoneId,
    to: room.label,
    players: mentionable.choices,
    disabled: !chat.joined || chat.muted === null,
    away: !chat.joined && chat.hasLines,
    answered: answered
      ? {
          id: answered.id,
          playerId: answered.sender.playerId,
          name: playerOf(answered.sender.playerId, answered.sender.displayName).name,
          content: answered.content,
        }
      : null,
    forgetAnswered: () => setAnsweredId(null),
    send: (content, metadata) => chat.sendMessage({ content, zoneId: room.zoneId, metadata }),
  });

  const actionsOf = (line: ChatLine): LineActions => {
    const reply = () => {
      setAnsweredId(line.id);
      setOpenedId(null);
    };
    const { senderId, isMuted } = line;
    if (isMuted) return { mute };
    if (senderId === self) return { reply };
    return { reply, message: () => chatActions.openConversation(senderId), mute, realm: map?.realmOf(senderId) };
  };

  const waitingLine = () => {
    if (chat.reconnecting) return words.offlineBanner.reconnecting;
    return chat.shut ? words.chat.unavailableLine : words.chat.loading;
  };

  const list = (): UiChildren => {
    if (!chat.zone || !chat.hasLines) return [chatLine(waitingLine())];
    if (chat.muted === null) return [chatLine(words.chat.loading)];
    const { historyError, isFetchingHistory, lastFetchedCursor } = chat.zone;
    const isEmpty = chat.messages.length === 0 && !isFetchingHistory && !historyError;
    return [
      historyError && lastFetchedCursor && historyFailure(historyError, () => void chat.loadHistory(lastFetchedCursor)),
      isFetchingHistory && chatLine(words.chat.loadingOlder),
      isEmpty && chatLine(words.chat.noMessages),
      ...chatLines({
        lines: roomLines(chat.messages, drawn.first, chat.muted, playerOf),
        names: mentionable.names,
        me: mentionable.me,
        aspectByName: mentionable.aspectByName,
        opened: openedId,
        open: (id) => setOpenedId((now) => (now === id ? null : id)),
        actionsOf,
        openLink: links.open,
        readPlace,
        ...calls,
        showQuoted: drawn.showQuoted,
      }),
    ];
  };

  const foot = (): UiChildren => {
    if (chat.readOnly) return [chatLine(words.chat.registeredWrite)];
    if (chat.timeoutLeft !== null)
      return [chatLine(words.chat.writeAgainIn(formatDuration(chat.timeoutLeft))), chatLine(words.chat.timeoutReason)];
    return [
      chat.refusal && text(REFUSALS[chat.refusal], windowKit().look.type.label, windowKit().look.tone.bad),
      calls.jump,
      ...composer(),
    ];
  };

  const latest = { nearOldest: drawn.nearOldest, moved: calls.moved };

  return (
    <ChatPlace
      asked={links.asked}
      content={{
        title: words.chat.chat,
        name: room.label,
        close: onClose,
        tabs,
        list,
        latest,
        foot,
      }}
    />
  );
};

const roomLines = (
  messages: readonly WorldChatMessage[],
  first: number,
  muted: readonly string[],
  playerOf: ReadPlayer,
): ChatLine[] => {
  const days = computeDateSeparators([...messages]);
  const quotedPlayer = ({ id, playerId }: { id: string; playerId: string }) =>
    playerOf(playerId, messages.find((message) => message.id === id)?.sender.displayName);
  return messages.flatMap((message, index) => {
    if (index < first) return [];
    const { sender, content, createdAt, metadata } = message;
    const reply = replyOf(metadata);
    const previous = messages[index - 1];
    const starts =
      days.has(index) ||
      startsRun(previous && { senderId: previous.sender.playerId, createdAt: previous.createdAt }, {
        senderId: sender.playerId,
        createdAt,
        replies: reply !== null,
      });
    const isMuted = muted.includes(sender.playerId);
    if (isMuted && !starts) return [];
    return [
      {
        id: message.id,
        senderId: sender.playerId,
        day: days.get(index),
        from: starts ? { ...playerOf(sender.playerId, sender.displayName), time: sentAt(createdAt) } : undefined,
        quote: reply && !isMuted ? { ...quotedPlayer(reply), id: reply.id, excerpt: reply.excerpt } : undefined,
        content,
        place: placeOf(metadata),
        isMuted,
      },
    ];
  });
};

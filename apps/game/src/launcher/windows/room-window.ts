import { formatDuration } from "@bibliothecadao/types";
import { useState } from "react";

import { TONE, TYPE } from "@/three/ui/ui-kit";
import { text, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { useChatMentions } from "@/ui/features/social/realtime-chat/hooks/use-chat-mentions";
import { useChatPeople } from "@/ui/features/social/realtime-chat/hooks/use-chat-people";
import {
  useRealtimeChatActions,
  useRealtimeChatSelector,
} from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { useRoomChat } from "@/ui/features/social/realtime-chat/hooks/use-room-chat";
import type { ChatRoom } from "@/ui/features/social/realtime-chat/model/chat-rooms";
import { computeDateSeparators, startsRun } from "@/ui/features/social/realtime-chat/model/message-grouping";
import { placeOf } from "@/ui/features/social/realtime-chat/model/place";
import { replyMetadata, replyOf } from "@/ui/features/social/realtime-chat/model/reply";
import type { WorldChatMessage } from "@/ui/features/social/realtime-chat/model/types";
import { useMute } from "@/ui/features/social/realtime-chat/hooks/use-mute";

import { chatLine, chatWindow, historyFailure, useChatTabs } from "./chat-frame";
import { type ChatLine, chatLines, type LineActions, sentAt } from "./chat-lines";
import { useComposer } from "./use-composer";
import { useLinkQuestion } from "./use-link-question";
import { useSmallWindow } from "./window-slot";

const REFUSALS = { "rate-limited": words.chat.rateLimited, refused: words.chat.refused } as const;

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
  const people = useChatPeople();
  const mentionable = useChatMentions(room.zoneId);
  const links = useLinkQuestion();
  const tabs = useChatTabs(rooms, room.zoneId);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [answeredId, setAnsweredId] = useState<string | null>(null);

  const messageOf = (id: string | null) => chat.messages.find((message) => message.id === id);
  const opened = messageOf(openedId);
  const answered = messageOf(answeredId);
  const nameOf = ({ sender }: WorldChatMessage) => people.nameOf(sender.playerId, sender.displayName);
  const mute = useMute(opened?.sender.playerId ?? "");

  const composer = useComposer({
    to: room.label,
    names: mentionable.choices.map(({ name }) => name),
    disabled: !chat.joined || chat.muted === null,
    answered: answered ? { id: answered.id, name: nameOf(answered), content: answered.content } : null,
    forgetAnswered: () => setAnsweredId(null),
    send: (content) =>
      chat.sendMessage({
        content,
        zoneId: room.zoneId,
        ...(answered && {
          metadata: replyMetadata({ id: answered.id, playerId: answered.sender.playerId, content: answered.content }),
        }),
      }),
  });

  const actionsOf = (line: ChatLine): LineActions => {
    const reply = () => {
      setAnsweredId(line.id);
      setOpenedId(null);
    };
    const sender = opened?.sender.playerId;
    if (!sender || sender === self) return { reply };
    if (line.isMuted) return { mute };
    return { reply, message: () => chatActions.openConversation(sender), mute };
  };

  const list = (): UiChildren => {
    if (!chat.joined)
      return [chatLine(chat.reconnecting ? words.offlineBanner.reconnecting : words.chat.unavailableLine)];
    if (!chat.zone || chat.muted === null) return [chatLine(words.chat.loading)];
    const { historyError, isFetchingHistory, lastFetchedCursor } = chat.zone;
    const isEmpty = chat.messages.length === 0 && !isFetchingHistory && !historyError;
    return [
      historyError && historyFailure(historyError, () => void chat.loadHistory(lastFetchedCursor ?? undefined)),
      isFetchingHistory && chatLine(words.chat.loadingOlder),
      isEmpty && chatLine(words.chat.noMessages),
      ...chatLines({
        lines: roomLines(chat.messages, chat.muted, people),
        names: mentionable.names,
        me: mentionable.me,
        opened: openedId,
        open: (id) => setOpenedId((now) => (now === id ? null : id)),
        actionsOf,
        openLink: links.open,
      }),
    ];
  };

  const foot = (): UiChildren => {
    if (chat.readOnly) return [chatLine(words.chat.registeredWrite)];
    if (chat.timeoutLeft !== null)
      return [chatLine(words.chat.writeAgainIn(formatDuration(chat.timeoutLeft))), chatLine(words.chat.timeoutReason)];
    return [chat.refusal && text(REFUSALS[chat.refusal], TYPE.label, TONE.bad), composer()];
  };

  const { olderCursor, loadHistory } = chat;
  const latest = { nearOldest: olderCursor ? () => void loadHistory(olderCursor) : undefined };

  useSmallWindow(
    links.asked ??
      chatWindow({ title: words.chat.chat, name: room.label, close: onClose, head: tabs, list: list(), latest, foot }),
  );
  return null;
};

const roomLines = (
  messages: readonly WorldChatMessage[],
  muted: readonly string[],
  people: ReturnType<typeof useChatPeople>,
): ChatLine[] => {
  const days = computeDateSeparators([...messages]);
  return messages.flatMap((message, index) => {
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
        from: starts
          ? {
              id: sender.playerId,
              name: people.nameOf(sender.playerId, sender.displayName),
              portraitUrl: people.portraitOf(sender.playerId),
              time: sentAt(createdAt),
            }
          : undefined,
        quote: reply && !isMuted ? { name: people.nameOf(reply.playerId), excerpt: reply.excerpt } : undefined,
        content,
        place: placeOf(metadata),
        isMuted,
      },
    ];
  });
};

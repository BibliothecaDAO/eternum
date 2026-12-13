import { REPLY_METADATA_KEY } from "@bibliothecadao/types";

import { replyOf } from "./reply";
import type { RealtimeChatState, WorldChatMessage } from "./types";

type ChatWithMessages = Pick<
  RealtimeChatState,
  "worldZones" | "unreadWorldTotal" | "heldWorldMessages" | "removedMessageIds" | "identity" | "blockList"
>;

const withoutQuote = (message: WorldChatMessage): WorldChatMessage => {
  const { [REPLY_METADATA_KEY]: _quote, ...metadata } = message.metadata ?? {};
  return { ...message, metadata };
};

export const withoutRemoved = (messages: WorldChatMessage[], removed: readonly string[]): WorldChatMessage[] =>
  messages
    .filter((message) => !removed.includes(message.id))
    .map((message) => (removed.includes(replyOf(message.metadata)?.id ?? "") ? withoutQuote(message) : message));

const isSameLine = (one: WorldChatMessage, other: WorldChatMessage): boolean =>
  one.sender.playerId === other.sender.playerId && one.content === other.content;

export const goneFromRoom = (
  held: readonly WorldChatMessage[],
  sending: ReadonlySet<string>,
  latest: readonly WorldChatMessage[],
): string[] => {
  const listed = new Set(latest.map(({ id }) => id));
  const heldIds = new Set(held.map(({ id }) => id));
  const arrived = latest.filter(({ id }) => !heldIds.has(id));
  return held
    .filter((message) =>
      sending.has(message.id) ? arrived.some((line) => isSameLine(line, message)) : !listed.has(message.id),
    )
    .map(({ id }) => id);
};

const unreadAmong = (chat: ChatWithMessages, zoneId: string, removed: readonly string[]): number => {
  const { messages, unreadCount } = chat.worldZones[zoneId]!;
  if (unreadCount === 0) return 0;
  const counted = messages.filter(
    ({ sender }) => sender.playerId !== chat.identity?.playerId && !chat.blockList?.blocked.includes(sender.playerId),
  );
  return counted.slice(-unreadCount).filter(({ id }) => removed.includes(id)).length;
};

export const removeMessages = (
  chat: ChatWithMessages,
  zoneId: string,
  removed: readonly string[],
): Partial<ChatWithMessages> => {
  const removedMessageIds = [...chat.removedMessageIds, ...removed];
  const heldWorldMessages = chat.heldWorldMessages.flatMap((held) =>
    withoutRemoved([held.message], removed).map((message) => ({ ...held, message })),
  );
  const zone = chat.worldZones[zoneId];
  if (!zone) return { removedMessageIds, heldWorldMessages };
  const unread = unreadAmong(chat, zoneId, removed);
  return {
    removedMessageIds,
    heldWorldMessages,
    unreadWorldTotal: chat.unreadWorldTotal - unread,
    worldZones: {
      ...chat.worldZones,
      [zoneId]: {
        ...zone,
        messages: withoutRemoved(zone.messages, removed),
        unreadCount: zone.unreadCount - unread,
      },
    },
  };
};

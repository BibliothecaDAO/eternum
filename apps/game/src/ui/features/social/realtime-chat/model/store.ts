import { create } from "zustand";
import { toast } from "@/ui/features/event-feed/notify";

import { AudioManager } from "@/audio/core/AudioManager";
import { VERBOSE_LOGS_ENABLED } from "@/utils/dev-mode";
import {
  backoff,
  type BlockList,
  GLOBAL_CHAT_CHANNEL_ID,
  isBlockList,
  RealtimeClient,
  UNCLAIMED_NAME,
} from "@bibliothecadao/types";
import type {
  DirectMessage,
  DirectMessageOutboundMessage,
  DirectMessageReadReceipt,
  DirectMessageThread,
  DirectMessageThreadState,
  DirectMessageTyping,
  InitializeRealtimeClientParams,
  LoadWorldChatHistoryParams,
  PendingMessage,
  PlayerPresence,
  RealtimeChatStore,
  RealtimeConnectionStatus,
  WorldChatMessage,
  WorldChatOutboundMessage,
  WorldChatZoneState,
} from "./types";
import { fetchApi } from "@/runtime/app-api";
import { words } from "@/ui/design-system/kit/words";
import { receiptDue, threadShown } from "./direct-unread";
import { goneFromRoom, removeMessages, withoutRemoved } from "./removed-messages";

export const WORLD_HISTORY_PAGE_LIMIT = 50;

export const nextHistoryCursor = (
  history:
    | {
        hasMoreHistory: boolean;
        lastFetchedCursor?: string | null;
        isFetchingHistory: boolean;
        historyError?: string;
      }
    | undefined,
): string | null =>
  history && history.hasMoreHistory && history.lastFetchedCursor && !history.isFetchingHistory && !history.historyError
    ? history.lastFetchedCursor
    : null;

const loadWorldFirstPageIfNeeded = (state: RealtimeChatStore, zoneId: string) => {
  const zone = state.worldZones[zoneId];
  if (!zone || !state.baseUrl || !state.joinedZoneIds.includes(zoneId)) return;
  if (zone.lastFetchedCursor !== undefined || !zone.hasMoreHistory || zone.isFetchingHistory || zone.historyError)
    return;
  void state.actions.loadWorldHistory({ zoneId, limit: WORLD_HISTORY_PAGE_LIMIT });
};

const withLatestUnread = (
  state: RealtimeChatStore,
  zoneId: string,
): Partial<Pick<RealtimeChatStore, "worldZones" | "heldWorldMessages">> => {
  const zone = state.worldZones[zoneId];
  if (!zone) return {};
  return {
    heldWorldMessages: state.heldWorldMessages.filter((held) => held.zoneId !== zoneId),
    worldZones: {
      ...state.worldZones,
      [zoneId]: {
        ...zone,
        lastFetchedCursor: undefined,
        hasMoreHistory: true,
        isFetchingHistory: false,
        historyRead: undefined,
        historyError: undefined,
      },
    },
  };
};

const loadDirectFirstPageIfNeeded = (state: RealtimeChatStore, threadId: string) => {
  const thread = state.dmThreads[threadId];
  if (!thread || !state.baseUrl || !threadShown(state, threadId)) return;
  if (
    thread.lastFetchedCursor !== undefined ||
    !thread.hasMoreHistory ||
    thread.isFetchingHistory ||
    thread.historyError
  )
    return;
  void state.actions.loadDirectHistory(threadId);
};

const normalizeHttpBaseUrl = (raw: string): string => {
  try {
    const url = new URL(raw);
    if (url.protocol === "ws:") {
      url.protocol = "http:";
    } else if (url.protocol === "wss:") {
      url.protocol = "https:";
    }
    return url.toString();
  } catch {
    if (!raw) {
      return raw;
    }

    try {
      const fallback = new URL(`http://${raw}`);
      return fallback.toString();
    } catch {
      return raw;
    }
  }
};

const createWorldZoneState = (zoneId: string): WorldChatZoneState => ({
  zoneId,
  messages: [],
  unreadCount: 0,
  hasMoreHistory: true,
  lastFetchedCursor: undefined,
  isFetchingHistory: false,
  pendingMessages: [],
});

const createThreadState = (thread: DirectMessageThreadState["thread"]): DirectMessageThreadState => ({
  thread,
  messages: [],
  hasMoreHistory: true,
  lastFetchedCursor: undefined,
  isFetchingHistory: false,
  pendingMessages: [],
});

const timeOf = (value: string | Date | null | undefined) => (value ? new Date(value).getTime() : 0);

/** A conversation's lines with others added: each once, in time order. */
const mergeLines = <Line extends DirectMessage | WorldChatMessage>(held: Line[], incoming: Line[]): Line[] => {
  const heldIds = new Set(held.map((line) => line.id));
  const added = incoming.filter((line) => !heldIds.has(line.id));
  return added.length ? [...held, ...added].toSorted((a, b) => timeOf(a.createdAt) - timeOf(b.createdAt)) : held;
};

const toIsoTimestamp = (value: string | Date | null | undefined): string => {
  if (!value) return new Date().toISOString();
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
};

const normalizePresencePayload = (presence: PlayerPresence): PlayerPresence => ({
  playerId: presence.playerId,
  displayName: presence.displayName ?? null,
  isOnline: Boolean(presence.isOnline),
  isTypingInThreadIds: presence.isTypingInThreadIds ?? [],
});

const createFallbackThread = (message: DirectMessage): DirectMessageThread => {
  const createdAt = toIsoTimestamp(message.createdAt as string | Date | undefined);
  const participants = [message.senderId, message.recipientId].toSorted() as [string, string];
  return {
    id: message.threadId,
    participants,
    createdAt,
    updatedAt: createdAt,
    lastMessageId: message.id,
    unreadCounts: {},
  };
};

const normalizeWorldChatMessage = (message: WorldChatMessage): WorldChatMessage => ({
  ...message,
  createdAt:
    message.createdAt instanceof Date
      ? message.createdAt.toISOString()
      : (message.createdAt ?? new Date().toISOString()),
  location: message.location ?? undefined,
  metadata: message.metadata ?? undefined,
  sender: {
    playerId: message.sender.playerId,
    displayName: message.sender.displayName ?? undefined,
  },
});

const mapWorldChatRecordToMessage = (record: any, fallbackZoneId: string): WorldChatMessage =>
  normalizeWorldChatMessage({
    id: record.id,
    zoneId: record.zoneId ?? fallbackZoneId,
    content: record.content,
    createdAt: record.createdAt ?? new Date().toISOString(),
    location: record.location ?? undefined,
    metadata: record.metadata ?? undefined,
    sender: {
      playerId: record.sender?.playerId ?? record.senderId ?? "unknown",
      displayName: record.sender?.displayName ?? record.senderDisplayName ?? undefined,
    },
  });

const normalizeDirectMessage = (message: DirectMessage): DirectMessage => ({
  ...message,
  createdAt: toIsoTimestamp(message.createdAt as string | Date | undefined),
  metadata: message.metadata ?? undefined,
});

const mapDirectMessageRecord = (record: any): DirectMessage =>
  normalizeDirectMessage({
    id: record.id,
    threadId: record.threadId,
    senderId: record.senderId,
    recipientId: record.recipientId,
    content: record.content,
    metadata: record.metadata ?? undefined,
    createdAt: record.createdAt ?? new Date().toISOString(),
  });

const mapDirectThreadRecord = (record: any): DirectMessageThread => {
  if (!record) {
    throw new Error("Invalid direct message thread record");
  }

  let participants: [string, string] | undefined;
  if (Array.isArray(record.participants) && record.participants.length === 2) {
    participants = [record.participants[0], record.participants[1]];
  } else if (typeof record.playerAId === "string" && typeof record.playerBId === "string") {
    participants = [record.playerAId, record.playerBId];
  } else if (typeof record.id === "string" && record.id.includes("|")) {
    const [first, second] = record.id.split("|");
    if (first && second) {
      participants = [first, second];
    }
  }

  if (!participants) {
    throw new Error("Unable to resolve thread participants");
  }

  const sortedParticipants = participants.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0)) as [string, string];

  const createdAt = toIsoTimestamp(record.createdAt ?? record.lastMessageAt ?? new Date().toISOString());
  const updatedAtValue = record.updatedAt ?? record.lastMessageAt ?? null;
  const updatedAt = updatedAtValue ? toIsoTimestamp(updatedAtValue) : undefined;

  return {
    id: record.id ?? sortedParticipants.join("|"),
    participants: sortedParticipants,
    createdAt,
    updatedAt,
    lastMessageId: record.lastMessageId ?? undefined,
    unreadCounts: record.unreadCounts ?? {},
  };
};

const matchesIdentityAlias = (identity: { playerId: string } | undefined, candidate: string | null | undefined) => {
  if (!identity || !candidate) {
    return false;
  }
  if (identity.playerId === candidate) {
    return true;
  }
  return false;
};

const initialState: Omit<RealtimeChatStore, "actions"> = {
  client: null,
  connectionStatus: "idle",
  joinedZoneIds: [],
  leftZoneIds: [],
  lastConnectionError: undefined,
  identity: undefined,
  baseUrl: undefined,
  activeZoneId: undefined,
  activeThreadId: undefined,
  isShellOpen: false,
  drafts: {},
  chatRevealed: 0,
  worldZones: {},
  dmThreads: {},
  unreadWorldTotal: 0,
  onlinePlayers: {},
  typingIndicators: {},
  pendingReadReceipts: [],
  view: { kind: "room", zoneId: GLOBAL_CHAT_CHANNEL_ID },
  blockList: null,
  heldWorldMessages: [],
  rooms: [],
  grantedRooms: [],
  readOnlyZoneIds: [],
  roomRefusals: {},
  timedOutUntil: null,
  removedMessageIds: [],
};

/** The first wait before the block list is read again after a failed read; each further one doubles, up to a minute. */
const MUTES_RETRY_MS = 2_000;
const MUTES_RETRY_MAX_MS = 60_000;

export const useRealtimeChatStore = create<RealtimeChatStore>((set, get) => ({
  ...initialState,
  actions: {
    initializeClient: (params: InitializeRealtimeClientParams) => {
      const { client: existingClient } = get();
      existingClient?.close();

      const client = new RealtimeClient({
        baseUrl: params.baseUrl,
        rooms: params.rooms,
        // The inbox's own events. The rooms the player is in are each room's to say (joined:zone, left:zone): the inbox
        // dropping or coming back leaves a room whose socket stands as it is.
        onOpen: () => {
          if (get().client !== client) return;
          set({ connectionStatus: "connecting", lastConnectionError: undefined });
        },
        onClose: (event) => {
          if (get().client !== client) return;
          set({
            connectionStatus: event.wasClean ? "idle" : "error",
            lastConnectionError: event.reason || undefined,
          });
        },
        onError: (event) => {
          if (get().client !== client) return;
          set({
            connectionStatus: "error",
            lastConnectionError: event instanceof Event ? event.type : String(event),
          });
        },
        // Told after the drop itself: the status a player reads is that chat is coming back, not that it failed.
        onReconnecting: () => {
          if (get().client === client) set({ connectionStatus: "reconnecting" });
        },
        onMessage: (message) => {
          if (get().client !== client) return;
          const { actions } = get();

          switch (message.type) {
            case "connected":
              // The transport opens the player's rooms the server allows; each says it is joined when it opens.
              set({
                connectionStatus: "connected",
                grantedRooms: Array.isArray(message.channels) ? (message.channels as string[]) : [],
                leftZoneIds: [],
                identity: {
                  playerId: message.playerId as string,
                  displayName: (message.displayName as string | null | undefined) ?? undefined,
                },
                timedOutUntil: (message.timedOutUntil as number | null | undefined) ?? null,
              });
              // The inbox's handshake (a reconnect's too) lists the conversations, those that came while away with them.
              if (Array.isArray(message.threads)) {
                const listed = message.threads as { thread: unknown; lastMessage: unknown }[];
                set((state) => {
                  // A new connection tells its reads again: one sent on the connection before may have been lost.
                  const dmThreads = Object.fromEntries(
                    Object.entries(state.dmThreads).map(([id, held]) => [id, { ...held, receiptSent: undefined }]),
                  );
                  for (const record of listed) {
                    const thread = mapDirectThreadRecord(record.thread);
                    const held = dmThreads[thread.id] ?? createThreadState(thread);
                    const last = record.lastMessage ? [mapDirectMessageRecord(record.lastMessage)] : [];
                    dmThreads[thread.id] = { ...held, thread, messages: mergeLines(held.messages, last) };
                  }
                  return { dmThreads };
                });
              }
              break;
            case "joined:zone":
              set((state) => ({
                joinedZoneIds: [...new Set([...state.joinedZoneIds, message.zoneId as string])],
                leftZoneIds: state.leftZoneIds.filter((zoneId) => zoneId !== message.zoneId),
                ...withLatestUnread(state, message.zoneId as string),
                // The room says at its open whether the player writes there.
                readOnlyZoneIds:
                  message.canWrite === false
                    ? [...new Set([...state.readOnlyZoneIds, message.zoneId as string])]
                    : state.readOnlyZoneIds.filter((zoneId) => zoneId !== message.zoneId),
                // A room that dropped and came back ends the reconnecting it started.
                connectionStatus: state.connectionStatus === "reconnecting" ? "connected" : state.connectionStatus,
              }));
              actions.joinZone(message.zoneId as string);
              break;
            case "left:zone":
              set((state) => ({
                joinedZoneIds: state.joinedZoneIds.filter((zoneId) => zoneId !== message.zoneId),
                leftZoneIds: [...new Set([...state.leftZoneIds, message.zoneId as string])],
              }));
              break;
            case "world:message":
              // A room the player does not have counts nothing: nothing it says reaches the player.
              if (!get().joinedZoneIds.includes(message.zoneId as string)) break;
              actions.receiveWorldMessage(message.zoneId as string, message.message as WorldChatMessage, {
                clientMessageId: message.clientMessageId as string | undefined,
              });
              if (message.clientMessageId) {
                actions.resolvePendingMessage(message.clientMessageId as string, { status: "sent" });
              }
              break;
            case "world:removed":
              set((state) => removeMessages(state, message.zoneId as string, message.messageIds as string[]));
              break;
            case "rooms:timeout":
              set({ timedOutUntil: message.until as number | null });
              break;
            case "direct:message":
              actions.receiveDirectMessage(message.message as DirectMessage, message.thread as DirectMessageThread);
              if (message.clientMessageId) {
                actions.resolvePendingMessage(message.clientMessageId as string, { status: "sent" });
              }
              break;
            case "direct:thread": {
              // Read on one of the player's devices: every device takes the thread with its unread recounted.
              const thread = mapDirectThreadRecord(message.thread);
              set((state) => ({
                dmThreads: {
                  ...state.dmThreads,
                  [thread.id]: { ...(state.dmThreads[thread.id] ?? createThreadState(thread)), thread },
                },
              }));
              break;
            }
            case "direct:typing":
              set((state) => ({
                typingIndicators: {
                  ...state.typingIndicators,
                  [(message.typing as DirectMessageTyping).playerId]: message.typing as DirectMessageTyping,
                },
              }));
              break;
            case "direct:read":
              set((state) => ({
                pendingReadReceipts: [...state.pendingReadReceipts, message.receipt as DirectMessageReadReceipt],
              }));
              break;
            case "presence:sync":
              actions.setOnlinePlayers((message.players as PlayerPresence[]).map(normalizePresencePayload));
              break;
            case "presence:update":
              if (message.player) {
                actions.upsertOnlinePlayer(normalizePresencePayload(message.player as PlayerPresence));
              }
              break;
            case "presence:remove":
              set((state) => ({
                onlinePlayers: Object.fromEntries(
                  Object.entries(state.onlinePlayers).filter(([playerId]) => playerId !== message.playerId),
                ),
              }));
              break;
            case "error":
              // A room's refusal of the player's message is that room's (its last message not taken), not the
              // connection's; a refusal for want of registration means the player only reads there now.
              if (message.code === "timed_out") set({ timedOutUntil: message.until as number });
              if (typeof message.zoneId === "string") actions.refuseInRoom(message.zoneId, message.code as string);
              else
                set({
                  connectionStatus: "error",
                  lastConnectionError: message.message as string | undefined,
                });
              break;
            default:
              if (VERBOSE_LOGS_ENABLED) console.debug("[realtime] unhandled message", message);
          }
        },
      });

      const httpBaseUrl = normalizeHttpBaseUrl(params.baseUrl);

      set({
        client,
        rooms: [...params.rooms],
        identity: undefined,
        baseUrl: httpBaseUrl,
        connectionStatus: "connecting",
        joinedZoneIds: [],
        leftZoneIds: [],
        grantedRooms: [],
        lastConnectionError: undefined,
        blockList: null,
        heldWorldMessages: [],
      });
      // Who is muted is read before any room message is shown, counted or heard. A failed read is told once and tried
      // again, later each time, for as long as this connection stands.
      const readMutes = (attempt: number): Promise<void> =>
        get()
          .actions.loadBlockedPlayers()
          .catch((error: unknown) => {
            if (get().client !== client) return;
            if (attempt === 0) toast.failed(error, words.chat.mutesUnavailable);
            setTimeout(
              () => {
                if (get().client === client && get().blockList === null) void readMutes(attempt + 1);
              },
              backoff(attempt, MUTES_RETRY_MS, MUTES_RETRY_MAX_MS),
            );
          });
      void readMutes(0);
    },
    setRooms: (rooms) => {
      const before = get().rooms;
      if (before.length === rooms.length && before.every((zoneId, at) => zoneId === rooms[at])) return;
      set({ rooms: [...rooms] });
      get().client?.setRooms(rooms);
    },
    refuseInRoom: (zoneId, code) => {
      const zone = get().worldZones[zoneId];
      // The room answers in order: the refused message is the oldest still being sent there.
      const refused = zone?.pendingMessages.find((pending) => pending.status === "sending");
      set((state) => ({
        ...(code === "registration_required"
          ? { readOnlyZoneIds: [...new Set([...state.readOnlyZoneIds, zoneId])] }
          : !(code === "timed_out" && Number(state.timedOutUntil) > Date.now()) && {
              roomRefusals: { ...state.roomRefusals, [zoneId]: code === "rate_limited" ? "rate-limited" : "refused" },
            }),
        ...(zone && refused
          ? {
              worldZones: {
                ...state.worldZones,
                [zoneId]: {
                  ...zone,
                  messages: zone.messages.filter((line) => line.id !== refused.id),
                  pendingMessages: zone.pendingMessages.filter((pending) => pending.id !== refused.id),
                },
              },
            }
          : {}),
      }));
    },
    resetClient: () => {
      const { client } = get();
      client?.close();
      set({
        ...initialState,
      });
    },
    setConnectionStatus: (status: RealtimeConnectionStatus, errorMessage?: string) => {
      set({
        connectionStatus: status,
        lastConnectionError: errorMessage,
      });
    },
    joinZone: (zoneId: string) => {
      const { joinedZoneIds, worldZones } = get();
      if (!joinedZoneIds.includes(zoneId)) return;
      if (!worldZones[zoneId]) {
        set({
          worldZones: {
            ...worldZones,
            [zoneId]: createWorldZoneState(zoneId),
          },
        });
      }
      loadWorldFirstPageIfNeeded(get(), zoneId);
    },
    // Each view is read where it stands: the room shown counts nothing unread, a conversation open neither; leaving one
    // lets its messages count again.
    showRoom: (zoneId) => {
      const { actions } = get();
      actions.joinZone(zoneId);
      actions.setActiveThread(undefined);
      actions.setActiveZone(zoneId);
      set({ view: { kind: "room", zoneId } });
    },
    showMessages: () => {
      const { actions } = get();
      actions.setActiveZone(undefined);
      actions.setActiveThread(undefined);
      set({ view: { kind: "messages" } });
    },
    openConversation: (playerId) => {
      const { actions } = get();
      const threadId = actions.ensureDirectThread(playerId);
      if (!threadId) return;
      actions.setActiveZone(undefined);
      actions.setActiveThread(threadId);
      set({ view: { kind: "conversation", threadId } });
      loadDirectFirstPageIfNeeded(get(), threadId);
    },
    setActiveZone: (zoneId) => {
      const { worldZones, unreadWorldTotal, activeZoneId } = get();
      if (!zoneId) {
        if (activeZoneId !== undefined) {
          set({ activeZoneId: undefined });
        }
        return;
      }

      const existingZone = worldZones[zoneId];
      if (existingZone && activeZoneId === zoneId && existingZone.unreadCount === 0) {
        return;
      }

      const zoneState = existingZone ?? createWorldZoneState(zoneId);
      const nextWorldZones = {
        ...worldZones,
        [zoneId]: {
          ...zoneState,
          unreadCount: 0,
        },
      };

      const nextUnreadTotal = Math.max(unreadWorldTotal - zoneState.unreadCount, 0);

      set({
        activeZoneId: zoneId,
        worldZones: nextWorldZones,
        unreadWorldTotal: nextUnreadTotal,
      });
    },
    openAlert: (alert) => {
      const { actions, identity } = get();
      if ("room" in alert) actions.showRoom(alert.room);
      else {
        const peer = alert.thread.split("|").find((player) => player !== identity?.playerId);
        if (peer) actions.openConversation(peer);
        else actions.showMessages();
      }
      set((state) => ({ chatRevealed: state.chatRevealed + 1 }));
    },
    writeDraft: (conversation, text) => set(({ drafts }) => ({ drafts: { ...drafts, [conversation]: text } })),
    setShellOpen: (isOpen) => {
      const { isShellOpen } = get();
      if (isShellOpen === isOpen) {
        return;
      }
      set({ isShellOpen: isOpen });
    },
    ensureDirectThread: (participantId: string) => {
      const { identity, dmThreads } = get();
      const selfId = identity?.playerId;
      if (!selfId) {
        return undefined;
      }

      const selfAliases = new Set<string>([selfId]);

      if (selfAliases.has(participantId)) {
        return undefined;
      }

      const existingAliasThread = Object.entries(dmThreads).find(([, state]) => {
        const participants = new Set(state.thread.participants);
        const includesParticipant = participants.has(participantId);
        const includesSelf = Array.from(selfAliases).some((alias) => participants.has(alias));
        return includesParticipant && includesSelf;
      });

      if (existingAliasThread) {
        return existingAliasThread[0];
      }

      const participants = [selfId, participantId].toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0)) as [string, string];
      const threadId = `${participants[0]}|${participants[1]}`;
      const existingThread = dmThreads[threadId];

      if (existingThread) {
        return threadId;
      }

      const now = new Date().toISOString();
      const threadState = createThreadState({
        id: threadId,
        participants,
        createdAt: now,
        updatedAt: now,
        unreadCounts: {},
      });

      set({
        dmThreads: {
          ...dmThreads,
          [threadId]: threadState,
        },
      });

      return threadId;
    },
    setActiveThread: (threadId) => {
      if (get().activeThreadId !== threadId) set({ activeThreadId: threadId });
    },
    receiveWorldMessage: (zoneId, message, options) => {
      const { worldZones, activeZoneId, unreadWorldTotal, identity, isShellOpen, blockList } = get();
      if (blockList === null) {
        set((state) => ({
          heldWorldMessages: [
            ...state.heldWorldMessages,
            { zoneId, message, clientMessageId: options?.clientMessageId },
          ],
        }));
        return;
      }
      const zoneState = worldZones[zoneId] ?? createWorldZoneState(zoneId);
      const normalizedMessage = normalizeWorldChatMessage(message);

      const optimisticIndex = options?.clientMessageId
        ? zoneState.messages.findIndex((item) => item.id === options.clientMessageId)
        : -1;
      const serverIdIndex =
        optimisticIndex === -1 ? zoneState.messages.findIndex((item) => item.id === normalizedMessage.id) : -1;
      const replacementIndex = optimisticIndex >= 0 ? optimisticIndex : serverIdIndex;

      const nextMessages =
        replacementIndex >= 0
          ? [
              ...zoneState.messages.slice(0, replacementIndex),
              normalizedMessage,
              ...zoneState.messages.slice(replacementIndex + 1),
            ]
          : [...zoneState.messages, normalizedMessage].slice(-200);

      const pendingMessages = options?.clientMessageId
        ? zoneState.pendingMessages.filter((pending) => pending.id !== options.clientMessageId)
        : zoneState.pendingMessages;

      const isActiveZone = activeZoneId === zoneId;
      const isOwnMessage = matchesIdentityAlias(identity, normalizedMessage.sender.playerId);
      // A muted player's message is kept, as the room has it, but neither heard nor counted.
      const isMuted = blockList.blocked.includes(normalizedMessage.sender.playerId);
      const shouldIncrement = !isOwnMessage && !isMuted && replacementIndex === -1 && (!isShellOpen || !isActiveZone);

      if (shouldIncrement) {
        AudioManager.getInstance().play("ui.msg_receive");
      }

      const unreadCount = isShellOpen && isActiveZone ? 0 : zoneState.unreadCount + (shouldIncrement ? 1 : 0);
      const nextUnreadTotal = shouldIncrement ? unreadWorldTotal + 1 : unreadWorldTotal;

      set({
        worldZones: {
          ...worldZones,
          [zoneId]: {
            ...zoneState,
            messages: nextMessages,
            pendingMessages,
            unreadCount,
          },
        },
        unreadWorldTotal: nextUnreadTotal,
      });
    },
    receiveDirectMessage: (message, threadInfo) => {
      const { dmThreads, identity, activeThreadId, isShellOpen } = get();
      const normalizedMessage = normalizeDirectMessage(message);
      const existingThread = dmThreads[normalizedMessage.threadId];
      const baseThread = threadInfo ?? existingThread?.thread ?? createFallbackThread(normalizedMessage);
      const threadState = existingThread ?? createThreadState(baseThread);
      const messages = [...threadState.messages, normalizedMessage].slice(-200);
      const isOwnMessage = matchesIdentityAlias(identity, normalizedMessage.senderId);
      const isActiveThread = activeThreadId === normalizedMessage.threadId;
      // Heard and shown when it is not being read; what it adds to unread is the server's count, in its thread.
      if (!isOwnMessage && (!isShellOpen || !isActiveThread)) {
        AudioManager.getInstance().play("ui.msg_receive");
        const { onlinePlayers } = get();
        const senderName = onlinePlayers[normalizedMessage.senderId]?.displayName ?? UNCLAIMED_NAME;
        const preview = normalizedMessage.content.slice(0, 60);
        toast(`${senderName}: ${preview}`);
      }

      const updatedAt =
        normalizedMessage.createdAt instanceof Date
          ? normalizedMessage.createdAt.toISOString()
          : (normalizedMessage.createdAt ?? new Date().toISOString());

      set({
        dmThreads: {
          ...dmThreads,
          [normalizedMessage.threadId]: {
            ...threadState,
            thread: {
              ...baseThread,
              lastMessageId: normalizedMessage.id,
              updatedAt,
            },
            messages,
          },
        },
      });
    },
    setWorldHistory: (zoneId, messages, meta) => {
      const { worldZones } = get();
      set({
        worldZones: {
          ...worldZones,
          [zoneId]: {
            ...(worldZones[zoneId] ?? createWorldZoneState(zoneId)),
            ...meta,
            messages,
          },
        },
      });
    },
    setDirectHistory: (threadId, messages, meta) => {
      const { dmThreads } = get();
      const thread = dmThreads[threadId];
      if (!thread) return;

      set({
        dmThreads: {
          ...dmThreads,
          [threadId]: {
            ...thread,
            ...meta,
            messages,
          },
        },
      });
    },
    setOnlinePlayers: (players) => {
      const normalized = players.map((player) => ({
        ...player,
        isTypingInThreadIds: player.isTypingInThreadIds ?? [],
      }));
      const next = Object.fromEntries(normalized.map((player) => [player.playerId, player]));
      set({ onlinePlayers: next });
    },
    upsertOnlinePlayer: (player) => {
      const { onlinePlayers } = get();
      const normalized = {
        ...player,
        isTypingInThreadIds: player.isTypingInThreadIds ?? [],
      };
      set({
        onlinePlayers: {
          ...onlinePlayers,
          [normalized.playerId]: {
            ...onlinePlayers[normalized.playerId],
            ...normalized,
            isTypingInThreadIds: normalized.isTypingInThreadIds,
          },
        },
      });
    },
    markZoneAsRead: (zoneId) => {
      const { worldZones, unreadWorldTotal } = get();
      const zoneState = worldZones[zoneId];
      if (!zoneState || zoneState.unreadCount === 0) {
        return;
      }

      set({
        worldZones: {
          ...worldZones,
          [zoneId]: {
            ...zoneState,
            unreadCount: 0,
          },
        },
        unreadWorldTotal: Math.max(unreadWorldTotal - zoneState.unreadCount, 0),
      });
    },
    // Read here, and told to the server when a receipt is due (receiptDue): it recounts its unread and tells every
    // device of the player.
    markThreadAsRead: (threadId) => {
      const state = get();
      const due = receiptDue(state, threadId);
      if (!due || !state.identity) return;
      set({ dmThreads: { ...state.dmThreads, [threadId]: { ...state.dmThreads[threadId]!, receiptSent: due.id } } });
      void state.actions.acknowledgeDirectRead({
        threadId,
        messageId: due.id,
        readerId: state.identity.playerId,
        readAt: new Date().toISOString(),
      });
    },
    enqueuePendingMessage: (message: PendingMessage) => {
      const { worldZones, dmThreads } = get();
      if (message.zoneId) {
        const zoneState = worldZones[message.zoneId] ?? createWorldZoneState(message.zoneId);
        set({
          worldZones: {
            ...worldZones,
            [message.zoneId]: {
              ...zoneState,
              pendingMessages: [...zoneState.pendingMessages, message],
            },
          },
        });
        return;
      }

      if (message.threadId && dmThreads[message.threadId]) {
        const threadState = dmThreads[message.threadId];
        set({
          dmThreads: {
            ...dmThreads,
            [message.threadId]: {
              ...threadState,
              pendingMessages: [...threadState.pendingMessages, message],
            },
          },
        });
      }
    },
    resolvePendingMessage: (messageId, updates) => {
      const { worldZones, dmThreads } = get();

      const shouldRemove = updates.status === "sent" && !updates.errorMessage;
      const updateList = (list: PendingMessage[]) =>
        shouldRemove
          ? list.filter((pending) => pending.id !== messageId)
          : list.map((pending) => (pending.id === messageId ? { ...pending, ...updates } : pending));

      const nextWorldZones = Object.fromEntries(
        Object.entries(worldZones).map(([zoneId, state]) => [
          zoneId,
          {
            ...state,
            pendingMessages: updateList(state.pendingMessages),
          },
        ]),
      );

      const nextThreads = Object.fromEntries(
        Object.entries(dmThreads).map(([threadId, state]) => [
          threadId,
          {
            ...state,
            pendingMessages: updateList(state.pendingMessages),
          },
        ]),
      );

      set({
        worldZones: nextWorldZones,
        dmThreads: nextThreads,
      });
    },
    sendWorldMessage: async (zoneId, payload) => {
      const { client, identity, worldZones, joinedZoneIds } = get();
      if (!client || !joinedZoneIds.includes(zoneId)) return;

      const optimisticId =
        (typeof crypto !== "undefined" && "randomUUID" in crypto && crypto.randomUUID()) ||
        `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const createdAt = new Date().toISOString();

      const optimisticMessage: WorldChatMessage = {
        id: optimisticId,
        zoneId,
        content: payload.content,
        createdAt,
        sender: {
          playerId: identity?.playerId ?? "local-player",
          displayName: identity?.displayName,
        },
        location: payload.location,
        metadata: payload.metadata,
      };

      const pending: PendingMessage = {
        id: optimisticId,
        content: payload.content,
        createdAt,
        zoneId,
        status: "sending",
      };

      const existingZone = worldZones[zoneId] ?? createWorldZoneState(zoneId);
      // A new message puts the room's last refusal away.
      const roomRefusals = { ...get().roomRefusals };
      delete roomRefusals[zoneId];
      set({
        worldZones: {
          ...worldZones,
          [zoneId]: {
            ...existingZone,
            messages: [...existingZone.messages, optimisticMessage].slice(-200),
            pendingMessages: [...existingZone.pendingMessages, pending],
          },
        },
        roomRefusals,
      });

      const message: WorldChatOutboundMessage = {
        type: "world:publish",
        zoneId,
        payload,
        clientMessageId: optimisticId,
      };

      try {
        client.send(message);
        AudioManager.getInstance().play("ui.msg_send");
      } catch (error) {
        set((state) => {
          const zoneState = state.worldZones[zoneId];
          if (!zoneState) return state;
          return {
            worldZones: {
              ...state.worldZones,
              [zoneId]: {
                ...zoneState,
                pendingMessages: zoneState.pendingMessages.map((item) =>
                  item.id === optimisticId
                    ? { ...item, status: "error", errorMessage: error instanceof Error ? error.message : String(error) }
                    : item,
                ),
              },
            },
          };
        });
      }
    },
    sendDirectMessage: async (threadId, recipientId, content, metadata) => {
      const { client } = get();
      if (!client) return;
      const message: DirectMessageOutboundMessage = {
        type: "direct:message",
        payload: {
          threadId,
          recipientId,
          content,
          ...(metadata ? { metadata } : {}),
        },
      };
      client.send(message);
      AudioManager.getInstance().play("ui.msg_send");
    },
    acknowledgeDirectRead: async (receipt: DirectMessageReadReceipt) => {
      const { client } = get();
      if (!client) return;
      client.send({
        type: "direct:read",
        payload: receipt,
      });
    },
    updateTypingState: (payload: DirectMessageTyping) => {
      const { client } = get();
      client?.send({
        type: "direct:typing",
        payload,
      });
      set((state) => ({
        typingIndicators: {
          ...state.typingIndicators,
          [payload.playerId]: payload,
        },
      }));
    },
    setWorldHistoryLoading: (zoneId, isLoading) => {
      const { worldZones } = get();
      const zoneState = worldZones[zoneId] ?? createWorldZoneState(zoneId);
      set({
        worldZones: {
          ...worldZones,
          [zoneId]: {
            ...zoneState,
            isFetchingHistory: isLoading,
          },
        },
      });
    },
    setDirectHistoryLoading: (threadId, isLoading) => {
      const { dmThreads } = get();
      const threadState = dmThreads[threadId];
      if (!threadState) return;
      set({
        dmThreads: {
          ...dmThreads,
          [threadId]: {
            ...threadState,
            isFetchingHistory: isLoading,
          },
        },
      });
    },
    loadWorldHistory: async ({ zoneId, cursor, limit, since }: LoadWorldChatHistoryParams) => {
      const { baseUrl, client, joinedZoneIds } = get();
      if (!baseUrl || !joinedZoneIds.includes(zoneId) || get().worldZones[zoneId]?.isFetchingHistory) return;
      const historyRead = Symbol("historyRead");
      const isOutdated = () => get().client !== client || get().worldZones[zoneId]?.historyRead !== historyRead;
      const held = cursor ? [] : (get().worldZones[zoneId]?.messages ?? []);

      set((state) => {
        const zoneState = state.worldZones[zoneId] ?? createWorldZoneState(zoneId);
        return {
          worldZones: {
            ...state.worldZones,
            [zoneId]: {
              ...zoneState,
              isFetchingHistory: true,
              historyRead,
              historyError: undefined,
            },
          },
        };
      });

      try {
        const url = new URL("/api/chat/world", baseUrl);
        url.searchParams.set("zoneId", zoneId);
        if (cursor) url.searchParams.set("cursor", cursor);
        if (limit) url.searchParams.set("limit", String(limit));
        if (since) {
          const sinceValue = since instanceof Date ? since.toISOString() : since;
          url.searchParams.set("since", sinceValue);
        }

        const response = await fetchApi(url.toString(), { credentials: "include" });

        if (!response.ok) {
          throw new Error(`Failed to load world chat history (${response.status})`);
        }

        const data = await response.json();
        if (isOutdated()) return;
        const incomingUnsorted = Array.isArray(data?.messages)
          ? (data.messages as any[]).map((record) => mapWorldChatRecordToMessage(record, zoneId))
          : [];

        const incoming = withoutRemoved(incomingUnsorted, get().removedMessageIds).toSorted(
          (a, b) => timeOf(a.createdAt) - timeOf(b.createdAt),
        );

        set((state) => {
          const currentZone = state.worldZones[zoneId] ?? createWorldZoneState(zoneId);
          const sending = new Set(currentZone.pendingMessages.map(({ id }) => id));
          const gone = new Set(goneFromRoom(held, sending, incoming));
          const standing = currentZone.messages.filter(({ id }) => !gone.has(id));

          return {
            worldZones: {
              ...state.worldZones,
              [zoneId]: {
                ...currentZone,
                messages: mergeLines(incoming, standing),
                pendingMessages: currentZone.pendingMessages.filter(({ id }) => !gone.has(id)),
                hasMoreHistory: Boolean(data?.nextCursor),
                lastFetchedCursor: data?.nextCursor ?? null,
                isFetchingHistory: false,
                historyError: undefined,
              },
            },
          };
        });
      } catch (error) {
        if (isOutdated()) return;
        console.error("Failed to load world chat history", error);
        set((state) => {
          const currentZone = state.worldZones[zoneId] ?? createWorldZoneState(zoneId);
          return {
            worldZones: {
              ...state.worldZones,
              [zoneId]: {
                ...currentZone,
                isFetchingHistory: false,
                historyError: words.chat.historyUnavailable,
              },
            },
          };
        });
      }
    },
    loadDirectHistory: async (threadId: string, cursor?: string) => {
      const { baseUrl, client } = get();
      if (!baseUrl || get().dmThreads[threadId]?.isFetchingHistory) return;

      set((state) => {
        const existing = state.dmThreads[threadId];
        if (!existing) {
          return state;
        }
        return {
          dmThreads: {
            ...state.dmThreads,
            [threadId]: {
              ...existing,
              isFetchingHistory: true,
              historyError: undefined,
            },
          },
        };
      });

      try {
        const url = new URL(`/api/chat/dm/threads/${threadId}/messages`, baseUrl);
        url.searchParams.set("limit", String(WORLD_HISTORY_PAGE_LIMIT));
        if (cursor) {
          url.searchParams.set("cursor", cursor);
        }

        const response = await fetchApi(url.toString(), { credentials: "include" });

        if (!response.ok) {
          if (response.status === 404) {
            if (get().client !== client) return;
            set((state) => {
              const existing = state.dmThreads[threadId];
              if (!existing) return state;
              return {
                dmThreads: {
                  ...state.dmThreads,
                  [threadId]: {
                    ...existing,
                    hasMoreHistory: false,
                    lastFetchedCursor: null,
                    isFetchingHistory: false,
                    historyError: undefined,
                  },
                },
              };
            });
            return;
          }
          throw new Error(`Failed to load direct chat history (${response.status})`);
        }

        const data = await response.json();
        // A page read for a client replaced since writes nothing into the one that replaced it.
        if (get().client !== client) return;
        const incoming = Array.isArray(data?.messages)
          ? (data.messages as any[]).map((record) => mapDirectMessageRecord(record))
          : [];

        set((state) => {
          const existing = state.dmThreads[threadId];
          const baseThread = existing?.thread ?? (incoming[0] ? createFallbackThread(incoming[0]) : undefined);

          if (!baseThread) {
            if (!existing) {
              return state;
            }
            return {
              dmThreads: {
                ...state.dmThreads,
                [threadId]: {
                  ...existing,
                  isFetchingHistory: false,
                  historyError: undefined,
                },
              },
            };
          }

          const threadState = existing ?? createThreadState(baseThread);

          return {
            dmThreads: {
              ...state.dmThreads,
              [threadId]: {
                ...threadState,
                messages: mergeLines(threadState.messages, incoming),
                hasMoreHistory: Boolean(data?.nextCursor),
                lastFetchedCursor: data?.nextCursor ?? null,
                isFetchingHistory: false,
                historyError: undefined,
              },
            },
          };
        });
      } catch (error) {
        if (get().client !== client) return;
        console.error("Failed to load direct chat history", error);
        set((state) => {
          const existing = state.dmThreads[threadId];
          if (!existing) return state;
          return {
            dmThreads: {
              ...state.dmThreads,
              [threadId]: {
                ...existing,
                isFetchingHistory: false,
                historyError: words.chat.historyUnavailable,
              },
            },
          };
        });
      }
    },
    loadBlockedPlayers: () => askBlockList("GET"),
    blockPlayer: (playerId) => askBlockList("POST", "", { realmsId: playerId }),
    unblockPlayer: (playerId) => askBlockList("DELETE", `/${encodeURIComponent(playerId)}`),
  },
}));

/**
 * Asks the server for the account's block list (a read, a block, an unblock: each answers the list with its version)
 * and holds the answer when it is the latest list this connection has seen, by its version, whatever order the
 * answers arrive in. A reply that came after its connection was replaced is not this connection's.
 */
const askBlockList = async (method: string, path = "", body?: unknown): Promise<void> => {
  const { baseUrl, client } = useRealtimeChatStore.getState();
  if (!baseUrl) return;
  const response = await fetchApi(new URL(`/api/chat/blocks${path}`, baseUrl), {
    method,
    credentials: "include",
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`Block list request failed (${response.status})`);
  const list: unknown = await response.json();
  if (!isBlockList(list)) throw new Error("Block list answer without its version");
  const held = useRealtimeChatStore.getState();
  if (held.client !== client || (held.blockList && list.version <= held.blockList.version)) return;
  holdBlockList({ blocked: [...list.blocked], version: list.version });
};

/**
 * The latest block list, held: the room messages held for it are taken as they would have been on arrival. Who shows
 * in Messages and conversations is read from it where they are drawn (threadShown); the conversations stay as the
 * server sent them.
 */
const holdBlockList = (list: BlockList) => {
  const { heldWorldMessages } = useRealtimeChatStore.getState();
  useRealtimeChatStore.setState({ blockList: list, heldWorldMessages: [] });
  const state = useRealtimeChatStore.getState();
  for (const { zoneId, message, clientMessageId } of heldWorldMessages)
    state.actions.receiveWorldMessage(zoneId, message, { clientMessageId });
  if (state.view.kind === "conversation") loadDirectFirstPageIfNeeded(state, state.view.threadId);
};

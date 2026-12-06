import type {
  DirectMessage,
  DirectMessageCreatePayload,
  DirectMessageReadReceipt,
  DirectMessageThread,
  DirectMessageTyping,
} from "./direct-messages";
import { GLOBAL_CHAT_CHANNEL_ID, type WorldChatMessage, type WorldChatPublishPayload } from "./world-chat";

export type JoinZoneMessage = { type: "join:zone"; zoneId: string };
export type LeaveZoneMessage = { type: "leave:zone"; zoneId: string };
export type WorldPublishMessage = {
  type: "world:publish";
  zoneId: string;
  payload: WorldChatPublishPayload;
  clientMessageId?: string;
};
type DirectMessageSendMessage = {
  type: "direct:message";
  payload: DirectMessageCreatePayload;
  clientMessageId?: string;
};
type DirectTypingMessage = {
  type: "direct:typing";
  payload: DirectMessageTyping;
};
type DirectReadMessage = {
  type: "direct:read";
  payload: DirectMessageReadReceipt;
};

export interface PlayerPresencePayload {
  playerId: string;
  displayName?: string | null;
  isOnline: boolean;
  isTypingInThreadIds?: string[];
}

export type RealtimeClientMessage =
  | JoinZoneMessage
  | LeaveZoneMessage
  | WorldPublishMessage
  | DirectMessageSendMessage
  | DirectTypingMessage
  | DirectReadMessage
  | { type: string; [key: string]: unknown };

type WorldBroadcastMessage = {
  type: "world:message";
  zoneId: string;
  message: WorldChatMessage;
  clientMessageId?: string;
};

type DirectBroadcastMessage = {
  type: "direct:message";
  message: DirectMessage;
  thread: DirectMessageThread;
  clientMessageId?: string;
};

/** A thread's state after its owner read it, to every device of the owner: its unread as the inbox recounted it. */
type DirectThreadBroadcastMessage = {
  type: "direct:thread";
  thread: DirectMessageThread;
};

type DirectTypingBroadcastMessage = {
  type: "direct:typing";
  typing: DirectMessageTyping;
};

type DirectReadBroadcastMessage = {
  type: "direct:read";
  receipt: DirectMessageReadReceipt;
};

type PresenceSyncBroadcastMessage = {
  type: "presence:sync";
  players: PlayerPresencePayload[];
};

type PresenceUpdateBroadcastMessage = {
  type: "presence:update";
  player: PlayerPresencePayload;
};

type PresenceRemoveBroadcastMessage = {
  type: "presence:remove";
  playerId: string;
};

export type RealtimeServerMessage =
  | {
      type: "connected";
      playerId: string;
      displayName?: string | null;
      channels: string[];
      /** From the inbox: the player's conversations, the latest first, each with its last line and unread. */
      threads?: { thread: DirectMessageThread; lastMessage: DirectMessage | null }[];
    }
  | { type: "joined:zone"; zoneId: string; canWrite?: boolean }
  | { type: "left:zone"; zoneId: string }
  | WorldBroadcastMessage
  | DirectBroadcastMessage
  | DirectThreadBroadcastMessage
  | DirectTypingBroadcastMessage
  | DirectReadBroadcastMessage
  | PresenceSyncBroadcastMessage
  | PresenceUpdateBroadcastMessage
  | PresenceRemoveBroadcastMessage
  /** A refusal or a fault; a room's names its room (`zoneId`), the client adding it. */
  | { type: "error"; message: string; code?: string; zoneId?: string }
  | { type: string; [key: string]: unknown };

export interface RealtimeClientOptions {
  /** The app's origin: chat is served under its /api/chat. */
  baseUrl: string;
  /**
   * The rooms the player has where they stand (Global, a game's own where its mode keeps one, a Blitz lobby's on its
   * page). The inbox's handshake names every room the account may read; only these are opened, so a room the player is
   * not shown never streams to them, and every handshake (each reconnect) opens them again. A lobby's room is open to
   * any signed-in reader (the room decides who writes), so it opens without the handshake naming it. `setRooms` changes
   * them as the player moves.
   */
  rooms: readonly string[];
  /**
   * Optional factory for constructing WebSocket instances.
   * This enables dependency injection during tests or on platforms
   * that do not expose `WebSocket` as a global.
   */
  createSocket?: (url: string) => WebSocket;
  onOpen?(socket: WebSocket): void;
  onMessage?(message: RealtimeServerMessage, raw?: MessageEvent): void;
  onClose?(event: CloseEvent): void;
  onError?(event: Event): void;
  /** A socket dropped and will be opened again by itself: the inbox, or a room the account had joined. */
  onReconnecting?(): void;
}

/**
 * How long a dropped socket waits before it is opened again, longer after each failure in a row. The last delay
 * repeats: the server allows thirty opens a minute for an account, and a refused room must not spend them.
 */
const RECONNECT_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
const CONNECT_WITHIN_MS = 10_000;
const INBOX = "inbox";

/** A Blitz lobby's room (`slot:<shard>:<name>`): any signed-in player reads it; the room decides who writes. */
export const isLobbyRoom = (zoneId: string) => zoneId.startsWith("slot:");

/**
 * The chat transport: one socket to the account's inbox, which carries direct messages and names the rooms the account
 * may join, and one socket per joined room. Its user sees one message stream, as with a single connection. Presence
 * comes from the world room only: everyone is in it, and a player leaving a game room is still online.
 *
 * A socket that drops is opened again by itself; one closed on purpose (the client closed, a room left) stays closed.
 * Only the socket a connection currently holds speaks for it: a replaced socket's late events are ignored.
 */
export class RealtimeClient {
  #inbox: WebSocket;
  #rooms = new Map<string, WebSocket>();
  /** The rooms the last handshake said the account may read. */
  #allowed: readonly string[] = [];
  #options: RealtimeClientOptions;
  #closed = false;
  /** The room this page shows the player now, visibly, on its push device: told to that room (room:seen). */
  #seen: { zoneId: string; device: string } | null = null;
  /** Failures in a row and the pending reopen, per connection: the inbox, or a room by its zone. */
  #failures = new Map<string, number>();
  #reopening = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(options: RealtimeClientOptions) {
    this.#options = options;
    this.#inbox = this.#connectInbox();
  }

  joinZone(zoneId: string) {
    if (!this.#rooms.has(zoneId)) this.#rooms.set(zoneId, this.#connectRoom(zoneId));
  }

  /** The rooms where the player now stands: a room gone is left, a new one opened once the account may read it. */
  setRooms(rooms: readonly string[]) {
    const before = this.#options.rooms;
    this.#options = { ...this.#options, rooms };
    for (const zoneId of before) if (!rooms.includes(zoneId)) this.leaveZone(zoneId);
    this.#openRooms();
  }

  /**
   * The room this page shows the player now, visibly, and the push device it is on; null when it shows none (chat
   * closed, another view, the page hidden, or no push device). The room hears it, and a mention there skips that device
   * alone; a socket open in the background is never taken as a reader. A room opened again hears it again.
   */
  setSeenRoom(seen: { zoneId: string; device: string } | null) {
    const before = this.#seen;
    if (before?.zoneId === seen?.zoneId && before?.device === seen?.device) return;
    this.#seen = seen;
    // A room still opening hears it when it opens (#connectRoom); one open hears it now.
    const tell = (zoneId: string, device: string | null) => {
      const room = this.#rooms.get(zoneId);
      if (room?.readyState === WebSocket.OPEN) room.send(JSON.stringify({ type: "room:seen", device }));
    };
    if (before && before.zoneId !== seen?.zoneId) tell(before.zoneId, null);
    if (seen) tell(seen.zoneId, seen.device);
  }

  #openRooms() {
    for (const zoneId of this.#options.rooms)
      if (this.#allowed.includes(zoneId) || isLobbyRoom(zoneId)) this.joinZone(zoneId);
  }

  leaveZone(zoneId: string) {
    this.#forgetReopening(zoneId);
    const room = this.#rooms.get(zoneId);
    if (!room) return;
    this.#rooms.delete(zoneId);
    closeQuietly(room);
    this.#options.onMessage?.({ type: "left:zone", zoneId });
  }

  send(message: RealtimeClientMessage) {
    if (message.type === "join:zone") return this.joinZone((message as JoinZoneMessage).zoneId);
    if (message.type === "leave:zone") return this.leaveZone((message as LeaveZoneMessage).zoneId);
    if (message.type === "world:publish") {
      const zoneId = (message as WorldPublishMessage).zoneId;
      this.joinZone(zoneId);
      return sendWhenOpen(this.#rooms.get(zoneId)!, message);
    }
    if (this.#inbox.readyState === WebSocket.CLOSED || this.#inbox.readyState === WebSocket.CLOSING) {
      // Opened again now, for this message: the reopen that was waiting is no longer owed.
      this.#forgetReopening(INBOX);
      this.#inbox = this.#connectInbox();
    }
    sendWhenOpen(this.#inbox, message);
  }

  close() {
    this.#closed = true;
    for (const zoneId of [...this.#reopening.keys()]) this.#forgetReopening(zoneId);
    closeQuietly(this.#inbox);
    for (const room of this.#rooms.values()) closeQuietly(room);
    this.#rooms.clear();
  }

  #connectInbox() {
    const socket = this.#open("/api/chat/inbox");
    const isInbox = () => !this.#closed && this.#inbox === socket;
    socket.addEventListener("open", () => {
      if (!isInbox()) return;
      this.#failures.delete(INBOX);
      this.#options.onOpen?.(socket);
    });
    socket.addEventListener("message", (event) => {
      if (!isInbox()) return;
      const message = safeParse(event.data);
      if (!message) return;
      if (message.type === "connected") {
        this.#allowed = (message.channels as string[] | undefined) ?? [];
        this.#openRooms();
      }
      this.#options.onMessage?.(message, event);
    });
    socket.addEventListener("close", (event) => {
      if (!isInbox()) return;
      this.#options.onClose?.(event);
      this.#reopenLater(INBOX, () => {
        this.#inbox = this.#connectInbox();
      });
    });
    socket.addEventListener("error", (event) => {
      if (isInbox()) this.#options.onError?.(event);
    });
    return socket;
  }

  #connectRoom(zoneId: string) {
    const socket = this.#open(`/api/chat/rooms/${encodeURIComponent(zoneId)}`);
    socket.addEventListener("message", (event) => {
      const message = safeParse(event.data);
      if (!message) return;
      if (message.type.startsWith("presence:") && zoneId !== GLOBAL_CHAT_CHANNEL_ID) return;
      // A room's error is about that room (a message it did not take): it says which.
      this.#options.onMessage?.(message.type === "error" ? { ...message, zoneId } : message, event);
    });
    socket.addEventListener("open", () => {
      if (this.#rooms.get(zoneId) !== socket) return;
      this.#failures.delete(zoneId);
      if (this.#seen?.zoneId === zoneId) socket.send(JSON.stringify({ type: "room:seen", device: this.#seen.device }));
    });
    socket.addEventListener("close", () => {
      if (this.#rooms.get(zoneId) !== socket) return;
      this.#rooms.delete(zoneId);
      this.#options.onMessage?.({ type: "left:zone", zoneId });
      this.#reopenLater(zoneId, () => this.joinZone(zoneId));
    });
    return socket;
  }

  /** A connection that dropped by itself is opened again after its next delay, and its user is told it will be. */
  #reopenLater(connection: string, reopen: () => void) {
    if (this.#closed || this.#reopening.has(connection)) return;
    const failures = this.#failures.get(connection) ?? 0;
    this.#failures.set(connection, failures + 1);
    this.#options.onReconnecting?.();
    this.#reopening.set(
      connection,
      setTimeout(
        () => {
          this.#reopening.delete(connection);
          if (!this.#closed) reopen();
        },
        RECONNECT_DELAYS_MS[Math.min(failures, RECONNECT_DELAYS_MS.length - 1)],
      ),
    );
  }

  #forgetReopening(connection: string) {
    clearTimeout(this.#reopening.get(connection));
    this.#reopening.delete(connection);
    this.#failures.delete(connection);
  }

  #open(path: string) {
    const url = new URL(this.#options.baseUrl);
    url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
    url.pathname = path;
    url.search = "";
    const socketFactory = this.#options.createSocket ?? ((target: string) => new WebSocket(target));
    return givenUpUnlessOpenWithin(socketFactory(url.toString()), CONNECT_WITHIN_MS);
  }
}

/**
 * Closes a socket this client no longer wants. One still connecting is closed once it opens: closing it sooner makes
 * the browser report "WebSocket is closed before the connection is established" for what is only a cleanup.
 */
const closeQuietly = (socket: WebSocket) => {
  if (socket.readyState === WebSocket.CONNECTING) {
    socket.addEventListener("open", () => socket.close(), { once: true });
    return;
  }
  socket.close();
};

const givenUpUnlessOpenWithin = (socket: WebSocket, ms: number): WebSocket => {
  const deadline = setTimeout(() => {
    if (socket.readyState === WebSocket.CONNECTING) socket.close();
  }, ms);
  const settle = () => clearTimeout(deadline);
  socket.addEventListener("open", settle, { once: true });
  socket.addEventListener("close", settle, { once: true });
  return socket;
};

const sendWhenOpen = (socket: WebSocket, message: RealtimeClientMessage) => {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
    return;
  }
  socket.addEventListener("open", () => socket.send(JSON.stringify(message)), { once: true });
};

const safeParse = (payload: unknown): RealtimeServerMessage | undefined => {
  try {
    if (typeof payload === "string") return JSON.parse(payload) as RealtimeServerMessage;
    if (typeof payload === "object" && payload) return payload as RealtimeServerMessage;
    return undefined;
  } catch {
    return undefined;
  }
};

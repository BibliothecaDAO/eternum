import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { DurableObject } from "cloudflare:workers";
import {
  GLOBAL_CHAT_CHANNEL_ID,
  REPLY_METADATA_KEY,
  worldChatPublishSchema,
  type PlayerPresencePayload,
  type WorldChatHistory,
  type WorldChatMessage,
  type WorldChatPublishPayload,
  type WorldPublishMessage,
} from "@bibliothecadao/types";

import {
  CHAT_HISTORY_PAGE,
  chatInboxOf,
  chatMemberOf,
  chatRoomOf,
  consumeChatBudget,
  readChatFrame,
  sendChat,
  type ChatMember,
} from "./chat-sockets";
import { pushMentions } from "./mention-push";
import { retentionCutoff, wakeAtNextExpiry } from "./retention";
import { isPushDeviceId } from "@bibliothecadao/notifications";
import { holdsSlur } from "./slurs";
import {
  CHAT_REMOVAL_LIMIT,
  SLUR_TIMEOUT_HOURS,
  type ChatTimeoutHours,
  type RemovedMessages,
  type RoomMessage,
} from "./moderation-api";

interface RoomMember extends ChatMember {
  canWrite: boolean;
  /**
   * The push device this socket's page shows the room on, visibly, as the page last said (room:seen); null or absent
   * while it does not. A socket open in the background shows nothing.
   */
  seenOn?: string | null;
}

/** A room keeps thirty days of messages (retention.ts), and never more than its last five hundred. */
const HISTORY_LIMIT = 500;

const HOUR_MS = 60 * 60 * 1000;

interface WriteRefusal {
  code: string;
  message: string;
  until?: number;
}

const NOT_SENT: WriteRefusal = { code: "not_sent", message: "The message was not sent." };
const timedOutUntil = (until: number): WriteRefusal => ({
  code: "timed_out",
  message: "You cannot write in chat rooms yet.",
  until,
});

interface MessageRow extends Record<string, SqlStorageValue> {
  id: string;
  senderId: string;
  senderName: string | null;
  content: string;
  location: string | null;
  metadata: string | null;
  createdAt: number;
}

/**
 * One chat room: its members' sockets and its history. Sockets use the hibernation API only, with no timer or
 * interval, so a room with no traffic is evicted from memory and costs nothing until the next message wakes it, or its
 * alarm, once, when its oldest message turns thirty days.
 *
 * Each member's inbox records the rooms it joins, so deleting an account closes its sockets here (`forgetMember`); a
 * socket admitted for an account its inbox already counts as deleted closes at once.
 */
export class ChatRoom extends DurableObject<Record<string, unknown>> {
  constructor(ctx: DurableObjectState, env: Record<string, unknown>) {
    super(ctx, env);
    ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, senderId TEXT NOT NULL, senderName TEXT, content TEXT NOT NULL,
         location TEXT, metadata TEXT, createdAt INTEGER NOT NULL);
       CREATE INDEX IF NOT EXISTS messages_created ON messages (createdAt);
       CREATE TABLE IF NOT EXISTS timed_out (realmsId TEXT PRIMARY KEY)`,
    );
  }

  /** A member's socket, already authenticated and admitted by the Worker, which names the member and the room. */
  override async fetch(request: Request): Promise<Response> {
    const member = chatMemberOf(request);
    const room = request.headers.get("x-chat-room");
    if (!member || !room) return new Response("chat member required", { status: 400 });
    await this.ctx.storage.put("room", room);
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server, [member.realmsId]);
    const canWrite = request.headers.get("x-chat-can-write") === "true";
    server.serializeAttachment({ ...member, canWrite } satisfies RoomMember);
    await this.forgetExpired();
    // Accepted before the inbox is asked: a deletion that lands while it answers finds this socket to close.
    if (!(await chatInboxOf(this.env, member.realmsId).enterRoom(room))) {
      server.close(1008, "account_deleted");
      return new Response(null, { status: 101, webSocket: client });
    }
    sendChat(server, {
      type: "joined:zone",
      zoneId: room,
      canWrite,
      history: this.page(room, undefined, CHAT_HISTORY_PAGE),
    });
    sendChat(server, { type: "presence:sync", players: this.presence() });
    this.broadcast({ type: "presence:update", player: presenceOf(member) }, server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const member = socket.deserializeAttachment() as RoomMember;
    const frame = readChatFrame(socket, data);
    if (!frame || !consumeChatBudget(socket)) return;
    if (frame.type === "room:seen") {
      const device = (frame as { device?: unknown }).device;
      socket.serializeAttachment({
        ...(socket.deserializeAttachment() as RoomMember),
        seenOn: isPushDeviceId(device) ? device : null,
      } satisfies RoomMember);
      return;
    }
    if (frame.type !== "world:publish") {
      sendChat(socket, { type: "error", code: "invalid_message", message: "Rooms take world:publish only." });
      return;
    }
    await this.publish(socket, member, frame as WorldPublishMessage);
  }

  override async webSocketClose(socket: WebSocket): Promise<void> {
    this.leave(socket);
  }

  override async webSocketError(socket: WebSocket): Promise<void> {
    this.leave(socket);
  }

  override async alarm(): Promise<void> {
    await this.forgetExpired();
  }

  /**
   * The account was deleted (account-deletion.ts): its sockets here close. Each close tells the room the account left,
   * as any leaving does, and a closing socket is no longer listed as present.
   */
  forgetMember(realmsId: string): void {
    this.ctx.storage.sql.exec("DELETE FROM timed_out WHERE realmsId = ?", realmsId);
    for (const socket of this.ctx.getWebSockets(realmsId)) socket.close(1008, "account_deleted");
  }

  /** Read-only readiness for the external monitor; it opens no socket and writes no message. */
  async health(): Promise<{ success: true }> {
    this.ctx.storage.sql.exec("SELECT id FROM messages LIMIT 1").toArray();
    return { success: true };
  }

  /** The room's history, newest first, a page before the cursor (an ISO time). */
  async history(cursor: string | undefined, limit: number): Promise<WorldChatHistory> {
    await this.forgetExpired();
    return this.page((await this.ctx.storage.get<string>("room")) ?? "", cursor, limit);
  }

  private page(room: string, cursor: string | undefined, limit: number): WorldChatHistory {
    const before = cursor ? Date.parse(cursor) : Number.MAX_SAFE_INTEGER;
    const rows = this.ctx.storage.sql
      .exec<MessageRow>("SELECT * FROM messages WHERE createdAt < ? ORDER BY createdAt DESC LIMIT ?", before, limit)
      .toArray();
    const messages = rows.map((row) => toWorldChatMessage(room, row));
    return { messages, nextCursor: rows.length === limit ? (messages.at(-1)?.createdAt as string) : null };
  }

  async messages(): Promise<RoomMessage[]> {
    await this.forgetExpired();
    return this.ctx.storage.sql
      .exec<MessageRow>("SELECT * FROM messages ORDER BY createdAt DESC")
      .toArray()
      .map(toRoomMessage);
  }

  async timedOut(): Promise<{ realmsId: string; until: number }[]> {
    const sql = this.ctx.storage.sql;
    const listed = sql.exec<{ realmsId: string }>("SELECT realmsId FROM timed_out").toArray();
    const read = await Promise.all(
      listed.map(async ({ realmsId }) => ({ realmsId, until: await this.inboxOf(realmsId).timedOutUntil() })),
    );
    return read.flatMap(({ realmsId, until }) => {
      if (until !== null) return [{ realmsId, until }];
      sql.exec("DELETE FROM timed_out WHERE realmsId = ?", realmsId);
      return [];
    });
  }

  async removeMessages(which: RemovedMessages): Promise<RoomMessage[]> {
    const room = await this.ctx.storage.get<string>("room");
    const sql = this.ctx.storage.sql;
    const [column, value] = "id" in which ? ["id", which.id] : ["senderId", which.realmsId];
    const removed = sql
      .exec<MessageRow>(
        `SELECT * FROM messages WHERE ${column} = ? ORDER BY createdAt LIMIT ?`,
        value,
        CHAT_REMOVAL_LIMIT,
      )
      .toArray()
      .map(toRoomMessage);
    if (removed.length === 0) return [];
    const messageIds = removed.map(({ id }) => id);
    const ids = JSON.stringify(messageIds);
    sql.exec(
      `UPDATE messages SET metadata = json_remove(metadata, '$.${REPLY_METADATA_KEY}')
         WHERE json_extract(metadata, '$.${REPLY_METADATA_KEY}.id') IN (SELECT value FROM json_each(?))`,
      ids,
    );
    sql.exec("DELETE FROM messages WHERE id IN (SELECT value FROM json_each(?))", ids);
    this.broadcast({ type: "world:removed", zoneId: room, messageIds });
    await this.forgetExpired();
    return removed;
  }

  async timeOut(realmsId: string, hours: ChatTimeoutHours): Promise<{ until: number } | null> {
    const until = Date.now() + hours * HOUR_MS;
    const sql = this.ctx.storage.sql;
    sql.exec("INSERT OR IGNORE INTO timed_out (realmsId) VALUES (?)", realmsId);
    if (await this.inboxOf(realmsId).timeOut(until)) return { until };
    sql.exec("DELETE FROM timed_out WHERE realmsId = ?", realmsId);
    return null;
  }

  async liftTimeout(realmsId: string): Promise<void> {
    await this.inboxOf(realmsId).timeOut(null);
    this.ctx.storage.sql.exec("DELETE FROM timed_out WHERE realmsId = ?", realmsId);
  }

  private inboxOf(realmsId: string) {
    return chatInboxOf(this.env, realmsId);
  }

  private async writeRefusal(member: RoomMember): Promise<WriteRefusal | null> {
    if (member.canWrite !== true) return { code: "registration_required", message: "Register for this slot to write." };
    try {
      const until = await this.inboxOf(member.realmsId).timedOutUntil();
      return until === null ? null : timedOutUntil(until);
    } catch (error) {
      console.error("chat_timeout_unread", error);
      return NOT_SENT;
    }
  }

  private async slurRefusal(
    member: RoomMember,
    { content, location, metadata }: WorldChatPublishPayload,
  ): Promise<WriteRefusal | null> {
    if (!holdsSlur(content)) return holdsSlur([location, metadata]) ? NOT_SENT : null;
    try {
      const global = chatRoomOf(this.env, GLOBAL_CHAT_CHANNEL_ID);
      const timedOut = await global.timeOut(member.realmsId, SLUR_TIMEOUT_HOURS);
      return timedOut ? timedOutUntil(timedOut.until) : NOT_SENT;
    } catch (error) {
      console.error("chat_slur_timeout_failed", error);
      return NOT_SENT;
    }
  }

  private async publish(socket: WebSocket, member: RoomMember, message: WorldPublishMessage) {
    const room = await this.ctx.storage.get<string>("room");
    const parsed = Schema.decodeUnknownResult(worldChatPublishSchema)(message.payload);
    if (Result.isFailure(parsed) || message.zoneId !== room || parsed.success.zoneId !== room) {
      sendChat(socket, { type: "error", code: "invalid_world_payload", message: "Invalid message for this room." });
      return;
    }
    const refusal = (await this.writeRefusal(member)) ?? (await this.slurRefusal(member, parsed.success));
    if (refusal) {
      sendChat(socket, { type: "error", ...refusal });
      return;
    }
    const row: MessageRow = {
      id: crypto.randomUUID(),
      senderId: member.realmsId,
      senderName: member.displayName ?? null,
      content: parsed.success.content,
      location: parsed.success.location ? JSON.stringify(parsed.success.location) : null,
      metadata: parsed.success.metadata ? JSON.stringify(this.withStandingQuote(parsed.success.metadata)) : null,
      createdAt: Date.now(),
    };
    this.ctx.storage.sql.exec(
      "INSERT INTO messages (id, senderId, senderName, content, location, metadata, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ...Object.values(row),
    );
    this.ctx.storage.sql.exec(
      "DELETE FROM messages WHERE id NOT IN (SELECT id FROM messages ORDER BY createdAt DESC LIMIT ?)",
      HISTORY_LIMIT,
    );
    await this.forgetExpired();
    this.broadcast({
      type: "world:message",
      zoneId: room,
      clientMessageId: message.clientMessageId,
      message: toWorldChatMessage(room, row),
    });
    // A player it mentions is told on each device not showing this room to them now.
    await pushMentions(this.env, room, row, (realmsId) => this.seenOn(realmsId));
  }

  private withStandingQuote(metadata: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
    const { [REPLY_METADATA_KEY]: quote, ...rest } = metadata;
    const id = (quote as { id?: unknown } | null | undefined)?.id;
    const stands =
      typeof id === "string" &&
      this.ctx.storage.sql.exec("SELECT 1 FROM messages WHERE id = ?", id).toArray().length > 0;
    return stands ? metadata : rest;
  }

  /** Deletes the messages past thirty days, and wakes the room again when the next one is (retention.ts). */
  async forgetExpired() {
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM messages WHERE createdAt <= ?", retentionCutoff());
    const { oldest } = sql.exec<{ oldest: number | null }>("SELECT MIN(createdAt) AS oldest FROM messages").one();
    await wakeAtNextExpiry(this.ctx.storage, oldest);
  }

  /** The push devices an account's sockets here show the room on, visibly, now. */
  private seenOn(realmsId: string): ReadonlySet<string> {
    return new Set(
      this.ctx.getWebSockets(realmsId).flatMap((socket) => (socket.deserializeAttachment() as RoomMember).seenOn ?? []),
    );
  }

  private leave(socket: WebSocket) {
    const member = socket.deserializeAttachment() as ChatMember | null;
    if (!member) return;
    const stillHere = this.ctx.getWebSockets(member.realmsId).some((other) => other !== socket);
    if (!stillHere) this.broadcast({ type: "presence:remove", playerId: member.realmsId }, socket);
  }

  private presence(): PlayerPresencePayload[] {
    const members = new Map<string, ChatMember>();
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      const member = socket.deserializeAttachment() as ChatMember;
      members.set(member.realmsId, member);
    }
    return [...members.values()].map(presenceOf);
  }

  private broadcast(payload: unknown, except?: WebSocket) {
    for (const socket of this.ctx.getWebSockets()) if (socket !== except) sendChat(socket, payload);
  }
}

const presenceOf = (member: ChatMember): PlayerPresencePayload => ({
  playerId: member.realmsId,
  displayName: member.displayName ?? null,
  isOnline: true,
});

const toRoomMessage = (row: MessageRow): RoomMessage => ({
  id: row.id,
  realmsId: row.senderId,
  name: row.senderName,
  text: row.content,
  at: row.createdAt,
});

const toWorldChatMessage = (room: string, row: MessageRow): WorldChatMessage => ({
  id: row.id,
  zoneId: room,
  content: row.content,
  createdAt: new Date(row.createdAt).toISOString(),
  ...(row.location ? { location: JSON.parse(row.location) } : {}),
  ...(row.metadata ? { metadata: JSON.parse(row.metadata) } : {}),
  sender: { playerId: row.senderId, ...(row.senderName ? { displayName: row.senderName } : {}) },
});

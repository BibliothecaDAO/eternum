import { act } from "react";
import { vi } from "vitest";

import { GLOBAL_CHAT_CHANNEL_ID } from "@bibliothecadao/types";
import { useRealtimeChatStore } from "@/ui/features/social/realtime-chat/model/store";

export const ME = "0x7";
export const ALDRIC = "0x1a1";
export const CORWIN = "0xc0e";
export const DAGNA = "0xd46";
export const THREAD = `${ME}|${ALDRIC}`;

interface Page {
  messages: readonly unknown[];
  nextCursor: string | null;
}
type Answer = Page | "fails" | undefined;

export class ChatSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static made: ChatSocket[] = [];
  readyState = ChatSocket.CONNECTING;
  readonly path: string;
  readonly sent: { type: string; payload?: Record<string, unknown> }[] = [];
  readonly #listeners = new Map<string, ((event: unknown) => void)[]>();
  constructor(url: string | URL) {
    this.path = decodeURIComponent(new URL(String(url)).pathname);
    ChatSocket.made.push(this);
  }
  addEventListener(type: string, listener: (event: unknown) => void) {
    this.#listeners.set(type, [...(this.#listeners.get(type) ?? []), listener]);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = ChatSocket.CLOSED;
  }
  drop() {
    this.readyState = ChatSocket.CLOSED;
    this.#listeners.get("close")?.forEach((listener) => listener({ wasClean: false, reason: "" }));
  }
  open() {
    this.readyState = ChatSocket.OPEN;
    this.#listeners.get("open")?.forEach((listener) => listener({}));
  }
  receive(...messages: unknown[]) {
    return act(async () => {
      for (const message of messages)
        this.#listeners.get("message")?.forEach((listener) => listener({ data: JSON.stringify(message) }));
    });
  }
}

export const sentAtMinute = (minute: number, second = 0) =>
  new Date(Date.UTC(2026, 9, 28, 12, minute, second)).toISOString();

export const said = (
  id: string,
  [playerId, displayName]: readonly [string, string],
  content: string,
  minute: number,
  metadata?: object,
  zoneId: string = GLOBAL_CHAT_CHANNEL_ID,
) => ({
  id,
  zoneId,
  sender: { playerId, displayName },
  content,
  createdAt: sentAtMinute(minute),
  metadata,
});

export const whispered = (id: string, senderId: string, content: string, minute: number, other = ALDRIC) => ({
  id,
  threadId: `${ME}|${other}`,
  senderId,
  recipientId: senderId === ME ? other : ME,
  content,
  createdAt: sentAtMinute(minute),
});

export const listed = (unread: number, last: ReturnType<typeof whispered>) => ({
  thread: {
    id: last.threadId,
    participants: last.threadId.split("|"),
    createdAt: sentAtMinute(0),
    updatedAt: last.createdAt,
    lastMessageId: last.id,
    unreadCounts: { [ME]: unread },
    typing: [],
  },
  lastMessage: last,
});

export const welcome = (...threads: ReturnType<typeof listed>[]) => ({
  type: "connected",
  playerId: ME,
  displayName: "Ysolde",
  channels: [GLOBAL_CHAT_CHANNEL_ID, "game:7"],
  threads,
});

export const openChatServer = () => {
  ChatSocket.made = [];
  const held: Record<"reads" | "writes" | "histories", (() => void)[]> = { reads: [], writes: [], histories: [] };
  const server = {
    room: (_cursor: string | null): Answer => ({ messages: [], nextCursor: null }),
    conversation: (_threadId: string): Answer => ({ messages: [], nextCursor: null }),
    asked: [] as { path: string; cursor: string | null }[],
    teamRooms: [] as string[],
    blocked: [] as string[],
    version: 0,
    blockReads: "now" as "now" | "held" | "down",
    blockWrites: "now" as "now" | "held" | "down",
    histories: "now" as "now" | "held",
    held,
    answerOldest: (kind: keyof typeof held) => act(async () => held[kind].shift()!()),
    blocks: (next: string[]) => {
      server.blocked = next;
      server.version += 1;
    },
    inbox: () => ChatSocket.made.findLast(({ path }) => path === "/api/chat/inbox")!,
    roomSocket: () => ChatSocket.made.findLast(({ path }) => path === `/api/chat/rooms/${GLOBAL_CHAT_CHANNEL_ID}`)!,
    greet: async (...threads: ReturnType<typeof listed>[]): Promise<void> => {
      await act(async () => server.inbox().open());
      const greeting = welcome(...threads);
      await server.inbox().receive({ ...greeting, channels: [...greeting.channels, ...server.teamRooms] });
    },
    join: async (joined?: readonly string[]): Promise<void> => {
      const rooms = joined ?? [GLOBAL_CHAT_CHANNEL_ID, ...server.teamRooms];
      await act(async () => server.roomSocket().open());
      const history = server.room(null);
      await server
        .roomSocket()
        .receive(...rooms.map((zoneId) => ({ type: "joined:zone", zoneId, canWrite: true, history })));
    },
    connect: async (...threads: ReturnType<typeof listed>[]): Promise<void> => {
      await server.greet(...threads);
      await server.join();
    },
    says: (...lines: ReturnType<typeof said>[]) =>
      server
        .roomSocket()
        .receive(...lines.map((message) => ({ type: "world:message", zoneId: message.zoneId, message }))),
    published: () =>
      server
        .roomSocket()
        .sent.filter(({ type }) => type === "world:publish")
        .map(({ payload }) => payload),
    close: () => {
      useRealtimeChatStore.getState().actions.resetClient();
      vi.unstubAllGlobals();
    },
  };
  const hold = (kind: keyof typeof held) => new Promise<void>((resolve) => held[kind].push(resolve));
  const json = (body: unknown) => Response.json(body);
  const down = () => new Response("{}", { status: 503 });
  const paged = (answer: Answer) => (answer === undefined || answer === "fails" ? down() : json(answer));
  const answerBlocks = async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "GET") {
      const now = { blocked: [...server.blocked], version: server.version };
      if (server.blockReads === "down") return down();
      if (server.blockReads === "held") await hold("reads");
      return json(now);
    }
    if (server.blockWrites === "down") return down();
    if (server.blockWrites === "held") await hold("writes");
    const id =
      method === "POST"
        ? (JSON.parse(String(init!.body)) as { realmsId: string }).realmsId
        : decodeURIComponent(path.split("/").at(-1)!);
    const others = server.blocked.filter((blocked) => blocked !== id);
    server.blocks(method === "POST" ? [...others, id] : others);
    return json({ blocked: server.blocked, version: server.version });
  };
  vi.stubGlobal("WebSocket", ChatSocket);
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
    const path = decodeURIComponent(url.pathname);
    if (path.startsWith("/api/chat/blocks")) return answerBlocks(path, init);
    server.asked.push({ path, cursor: url.searchParams.get("cursor") });
    if (path === "/api/chat/world") return paged(server.room(url.searchParams.get("cursor")));
    const thread = /^\/api\/chat\/dm\/threads\/(.+)\/messages$/.exec(path)?.[1];
    if (!thread) return new Response("{}", { status: 404 });
    if (server.histories === "held") await hold("histories");
    return paged(server.conversation(thread));
  });
  return server;
};

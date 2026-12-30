import {
  type DirectMessage,
  type DirectMessageThread,
  GLOBAL_CHAT_CHANNEL_ID,
  isLobbyRoom,
  type WorldChatMessage,
} from "@bibliothecadao/types";

import { LAB_SESSION } from "./app-lab-fixtures";

const PLAYERS_ONLINE = Array.from({ length: 24 }, (_, index) => ({
  playerId: `0x9${index}`,
  displayName: null,
  isOnline: true,
}));

interface LabConversation {
  thread: DirectMessageThread;
  messages: readonly DirectMessage[];
}

const labMutes = () => {
  let list = { blocked: [] as string[], version: 0 };
  const hold = (blocked: string[]) => (list = { blocked, version: list.version + 1 });
  return {
    answer: ({ pathname }: URL, { method = "GET", body }: RequestInit = {}) => {
      const others = (id: string) => list.blocked.filter((each) => each !== id);
      if (method === "POST") {
        const { realmsId } = JSON.parse(String(body)) as { realmsId: string };
        return hold([...others(realmsId), realmsId]);
      }
      return method === "DELETE" ? hold(others(decodeURIComponent(pathname.split("/").at(-1)!))) : list;
    },
  };
};

export const answerLabChat = ({
  gameRooms = [],
  history = () => [],
  conversations = [],
}: {
  gameRooms?: readonly string[];
  history?: (zoneId: string) => readonly WorldChatMessage[];
  conversations?: readonly LabConversation[];
}) => {
  const Network = window.WebSocket;
  const mutes = labMutes();
  const network = window.fetch.bind(window);
  const previousFetch = window.fetch;
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
    if (url.pathname === "/api/chat/world")
      return Promise.resolve(
        Response.json({ messages: history(url.searchParams.get("zoneId") ?? ""), nextCursor: null }),
      );
    const threadId = url.pathname.match(/^\/api\/chat\/dm\/threads\/(.+)\/messages$/)?.[1];
    if (threadId) {
      const held = conversations.find(({ thread }) => thread.id === decodeURIComponent(threadId));
      if (!held) return Promise.resolve(new Response(null, { status: 404 }));
      return Promise.resolve(Response.json({ messages: held.messages, nextCursor: null }));
    }
    if (url.pathname.startsWith("/api/chat/blocks")) return Promise.resolve(Response.json(mutes.answer(url, init)));
    return network(input, init);
  };
  const player = { playerId: LAB_SESSION.user.realmsId, displayName: LAB_SESSION.user.name };
  class LabInbox extends EventTarget {
    readyState = 1;
    constructor() {
      super();
      setTimeout(
        () =>
          this.#emit({
            type: "connected",
            ...player,
            channels: [GLOBAL_CHAT_CHANNEL_ID, ...gameRooms],
            threads: conversations.map(({ thread, messages }) => ({ thread, lastMessage: messages.at(-1) ?? null })),
          }),
        50,
      );
    }
    send(data: string) {
      const sent = JSON.parse(data) as { type: string; payload: Omit<DirectMessage, "id" | "senderId" | "createdAt"> };
      if (sent.type === "direct:read") {
        const read = conversations.find(({ thread }) => thread.id === sent.payload.threadId);
        if (read) this.#emit({ type: "direct:thread", thread: { ...read.thread, unreadCounts: {} } });
      }
      if (sent.type !== "direct:message") return;
      const createdAt = new Date().toISOString();
      const { threadId, recipientId } = sent.payload;
      this.#emit({
        type: "direct:message",
        message: { ...sent.payload, id: `lab-direct-${Date.now()}`, senderId: player.playerId, createdAt },
        thread: { id: threadId, participants: [player.playerId, recipientId], createdAt, unreadCounts: {} },
      });
    }
    close() {
      this.readyState = 3;
    }
    #emit(body: unknown) {
      this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(body) }));
    }
  }
  class LabRoom extends EventTarget {
    readyState = 1;
    #zoneId: string;
    constructor(zoneId: string) {
      super();
      this.#zoneId = zoneId;
      const canWrite = !isLobbyRoom(zoneId);
      setTimeout(() => {
        this.#emit({
          type: "joined:zone",
          zoneId,
          canWrite,
          history: { messages: history(zoneId), nextCursor: null },
        });
        this.#emit({ type: "presence:sync", players: PLAYERS_ONLINE });
      }, 50);
    }
    send(data: string) {
      const sent = JSON.parse(data) as {
        type: string;
        payload: Pick<WorldChatMessage, "content" | "metadata">;
        clientMessageId?: string;
      };
      // A room broadcasts what is published in it; what the page says it shows (room:seen) it only keeps.
      if (sent.type !== "world:publish") return;
      const message = {
        id: sent.clientMessageId ?? String(Date.now()),
        sender: player,
        zoneId: this.#zoneId,
        content: sent.payload.content,
        metadata: sent.payload.metadata,
        createdAt: new Date().toISOString(),
      };
      this.#emit({ type: "world:message", zoneId: this.#zoneId, message });
    }
    close() {
      this.readyState = 3;
    }
    #emit(body: unknown) {
      this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(body) }));
    }
  }
  const LabWebSocket = function (url: string | URL, protocols?: string | string[]) {
    const path = new URL(String(url)).pathname;
    if (path === "/api/chat/inbox") return new LabInbox();
    const room = path.match(/^\/api\/chat\/rooms\/(.+)$/);
    return room ? new LabRoom(decodeURIComponent(room[1]!)) : new Network(url, protocols);
  };
  // Its states, as the transport reads them (WebSocket.OPEN): without them nothing it sends would leave.
  window.WebSocket = Object.assign(LabWebSocket, {
    CONNECTING: 0,
    OPEN: 1,
    CLOSING: 2,
    CLOSED: 3,
  }) as unknown as typeof WebSocket;
  return () => {
    window.WebSocket = Network;
    window.fetch = previousFetch;
  };
};

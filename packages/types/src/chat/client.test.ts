import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RealtimeClient } from "./client";

/** A socket the test drives: it opens, receives and drops when told to, like a browser's. */
class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readyState = FakeSocket.CONNECTING;
  closedByClient = false;
  readonly sent: string[] = [];
  readonly #listeners = new Map<string, Array<{ listener: (event: unknown) => void; once: boolean }>>();

  static opened: FakeSocket[] = [];

  constructor(readonly url: string) {
    FakeSocket.opened.push(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void, options?: { once?: boolean }) {
    this.#listeners.set(type, [...(this.#listeners.get(type) ?? []), { listener, once: options?.once === true }]);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.closedByClient = true;
    this.readyState = FakeSocket.CLOSED;
    this.#emit("close", { wasClean: true, reason: "" });
  }

  open() {
    this.readyState = FakeSocket.OPEN;
    this.#emit("open", {});
  }

  receive(message: unknown) {
    this.#emit("message", { data: JSON.stringify(message) });
  }

  /** The connection is lost without anyone closing it. */
  drop() {
    this.readyState = FakeSocket.CLOSED;
    this.#emit("close", { wasClean: false, reason: "" });
  }

  #emit(type: string, event: unknown) {
    const listeners = this.#listeners.get(type) ?? [];
    this.#listeners.set(
      type,
      listeners.filter(({ once }) => !once),
    );
    listeners.forEach(({ listener }) => listener(event));
  }
}

const connect = (rooms: readonly string[] = ["game:7"]) => {
  const sockets: FakeSocket[] = [];
  FakeSocket.opened = sockets;
  const closes: unknown[] = [];
  const messages: Array<{ type: string; zoneId?: unknown }> = [];
  let reconnecting = 0;
  const client = new RealtimeClient({
    baseUrl: "https://chat.realms.party?playerId=0xvictim",
    rooms,
    onClose: (event) => closes.push(event),
    onMessage: (message) => messages.push(message),
    onReconnecting: () => (reconnecting += 1),
  });
  const paths = () => sockets.map(({ url }) => new URL(url).pathname);
  return { client, sockets, closes, messages, paths, reconnecting: () => reconnecting };
};

describe("RealtimeClient", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("opens the websocket without identity query parameters", () => {
    const { sockets } = connect();
    expect(sockets[0].url).toBe("wss://chat.realms.party/api/chat/inbox");
  });

  it("opens a dropped inbox again by itself, and says it is reconnecting", () => {
    const { sockets, closes, paths, reconnecting } = connect();
    sockets[0].open();
    sockets[0].drop();
    expect(closes).toHaveLength(1);
    expect(reconnecting()).toBe(1);
    expect(paths()).toEqual(["/api/chat/inbox"]);
    vi.advanceTimersByTime(1_000);
    expect(paths()).toEqual(["/api/chat/inbox", "/api/chat/inbox"]);
  });

  it("gives up a socket not open in 10 s, so a handshake lost on a dead link holds no other socket to its host", () => {
    const { sockets, paths, reconnecting } = connect();
    vi.advanceTimersByTime(9_999);
    expect(sockets[0].closedByClient).toBe(false);
    vi.advanceTimersByTime(1);
    expect(sockets[0].closedByClient).toBe(true);
    expect(reconnecting()).toBe(1);
    vi.advanceTimersByTime(1_000);
    expect(paths()).toEqual(["/api/chat/inbox", "/api/chat/inbox"]);
  });

  it("never gives up a socket that opened, however long it then stays quiet", () => {
    const { sockets, paths } = connect();
    sockets[0].open();
    vi.advanceTimersByTime(60_000);
    expect(sockets[0].closedByClient).toBe(false);
    expect(paths()).toEqual(["/api/chat/inbox"]);
  });

  it("waits longer after each failure in a row, and starts over once a socket has opened", () => {
    const { sockets, paths } = connect();
    sockets[0].drop();
    vi.advanceTimersByTime(1_000);
    sockets[1].drop();
    vi.advanceTimersByTime(1_999);
    expect(paths()).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(paths()).toHaveLength(3);
    sockets[2].open();
    sockets[2].drop();
    vi.advanceTimersByTime(1_000);
    expect(paths()).toHaveLength(4);
  });

  it("doubles its wait after each failure in a row up to 30 s, then keeps that wait", () => {
    const { sockets, paths } = connect();
    const waits: number[] = [];
    for (let failure = 0; failure < 7; failure += 1) {
      sockets[failure].drop();
      let waited = 0;
      while (paths().length === failure + 1) {
        vi.advanceTimersByTime(100);
        waited += 100;
      }
      waits.push(waited);
    }
    expect(waits).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
  });

  it("opens a dropped room again, and leaves a room that was left on purpose closed", () => {
    const { client, sockets, messages, paths } = connect(["world:global", "game:7"]);
    sockets[0].open();
    sockets[0].receive({ type: "connected", playerId: "p", channels: ["world:global", "game:7"] });
    expect(paths()).toEqual(["/api/chat/inbox", "/api/chat/rooms/world%3Aglobal", "/api/chat/rooms/game%3A7"]);

    sockets[1].open();
    sockets[1].drop();
    expect(messages.at(-1)).toEqual({ type: "left:zone", zoneId: "world:global" });
    vi.advanceTimersByTime(1_000);
    expect(paths().at(-1)).toBe("/api/chat/rooms/world%3Aglobal");

    client.leaveZone("game:7");
    expect(sockets[2].closedByClient).toBe(false);
    sockets[2].open();
    expect(sockets[2].closedByClient).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(paths().filter((path) => path === "/api/chat/rooms/game%3A7")).toHaveLength(1);
  });

  it("opens only the rooms the player has, of those the handshake allows: a game room not shown never opens", () => {
    const { sockets, paths } = connect(["world:global"]);
    sockets[0].open();
    sockets[0].receive({ type: "connected", playerId: "p", channels: ["world:global", "game:7", "game:9"] });
    expect(paths()).toEqual(["/api/chat/inbox", "/api/chat/rooms/world%3Aglobal"]);
  });

  it("opens Global before the inbox has answered, and a room of the player's own only once it is allowed", () => {
    const { paths } = connect(["world:global", "aspect:0x1:7:2"]);
    expect(paths()).toEqual(["/api/chat/inbox", "/api/chat/rooms/world%3Aglobal"]);
  });

  it("leaves a room the player may no longer read, and hears nothing more of it", () => {
    const team = "aspect:0x1:7:2";
    const { sockets, messages, paths } = connect([team]);
    sockets[0].open();
    sockets[0].receive({ type: "connected", playerId: "p", channels: ["world:global", team] });
    sockets[1].open();
    sockets[0].receive({ type: "connected", playerId: "p", channels: ["world:global", "aspect:0x1:7:3"] });
    expect(sockets[1].closedByClient).toBe(true);
    const heard = messages.length;
    sockets[1].receive({ type: "world:message", zoneId: team, message: { id: "m1" } });
    expect(messages).toHaveLength(heard);
    vi.advanceTimersByTime(60_000);
    expect(paths()).toEqual(["/api/chat/inbox", "/api/chat/rooms/aspect%3A0x1%3A7%3A2"]);
  });

  it("keeps the player's rooms when the server could not read them", () => {
    const team = "aspect:0x1:7:2";
    const { sockets } = connect([team]);
    sockets[0].open();
    sockets[0].receive({ type: "connected", playerId: "p", channels: ["world:global", team] });
    sockets[1].open();
    sockets[0].receive({ type: "connected", playerId: "p", channels: ["world:global"], channelsUnread: true });
    expect(sockets[1].closedByClient).toBe(false);
  });

  it("opens what dropped at once when asked to, never twice", () => {
    const { client, sockets, paths } = connect(["world:global"]);
    sockets[0].open();
    sockets[1].open();
    client.reconnectNow();
    expect(paths()).toHaveLength(2);
    sockets[0].drop();
    sockets[1].drop();
    client.reconnectNow();
    expect(paths().slice(2)).toEqual(["/api/chat/inbox", "/api/chat/rooms/world%3Aglobal"]);
    vi.advanceTimersByTime(5_000);
    expect(paths()).toHaveLength(4);
  });

  it("asks again which rooms the player has with a new greeting, the rooms open left as they are", () => {
    const { client, sockets, closes, paths, reconnecting } = connect(["world:global", "game:7"]);
    client.askRoomsAgain();
    expect(paths()).toHaveLength(2);
    sockets[0].open();
    sockets[1].open();
    client.askRoomsAgain();
    expect(paths().slice(2)).toEqual(["/api/chat/inbox"]);
    expect([sockets[0].closedByClient, sockets[1].closedByClient]).toEqual([true, false]);
    expect([closes.length, reconnecting()]).toEqual([0, 0]);
    sockets[2].open();
    sockets[2].receive({ type: "connected", playerId: "p", channels: ["world:global", "game:7"] });
    expect(paths().at(-1)).toBe("/api/chat/rooms/game%3A7");
  });

  it("opens the same rooms again when a dropped inbox reconnects, never the hidden ones", () => {
    const { sockets, paths } = connect(["world:global"]);
    const handshake = { type: "connected", playerId: "p", channels: ["world:global", "game:7"] };
    sockets[0].open();
    sockets[0].receive(handshake);
    sockets[0].drop();
    vi.advanceTimersByTime(1_000);
    const inbox = sockets.at(-1)!;
    inbox.open();
    inbox.receive(handshake);
    expect(paths().filter((path) => path.includes("game"))).toEqual([]);
  });

  it("opens a game's room where it is shown (Blitz's, with its switch on), and only once the handshake allows it", () => {
    const shown = connect(["world:global", "game:7"]);
    shown.sockets[0].open();
    shown.sockets[0].receive({ type: "connected", playerId: "p", channels: ["world:global"] });
    expect(shown.paths()).toEqual(["/api/chat/inbox", "/api/chat/rooms/world%3Aglobal"]);
    shown.sockets[0].receive({ type: "connected", playerId: "p", channels: ["world:global", "game:7"] });
    expect(shown.paths()).toContain("/api/chat/rooms/game%3A7");
  });

  it("opens and leaves rooms as the player moves, on the one connection: a game room still only once allowed", () => {
    const { client, sockets, paths, messages } = connect(["world:global"]);
    sockets[0].open();
    sockets[0].receive({ type: "connected", playerId: "p", channels: ["world:global"] });
    const lobby = "slot:0x1:blitz-1630";
    client.setRooms([lobby, "world:global", "game:7"]);
    // A lobby's room opens at once (any signed-in player reads it); the game room waits for a handshake allowing it.
    expect(paths()).toEqual([
      "/api/chat/inbox",
      "/api/chat/rooms/world%3Aglobal",
      "/api/chat/rooms/slot%3A0x1%3Ablitz-1630",
    ]);
    sockets[2]!.open();
    client.setRooms(["world:global"]);
    expect(sockets[2]!.closedByClient).toBe(true);
    expect(messages.at(-1)).toEqual({ type: "left:zone", zoneId: lobby });
    // The inbox was never opened again.
    expect(paths().filter((path) => path === "/api/chat/inbox")).toHaveLength(1);
  });

  it("tells a room when it is seen and on which device, the room it leaves that it no longer is, and a reopened room again", () => {
    const lobby = "slot:0x1:blitz-1630";
    const { client, sockets } = connect([lobby, "world:global"]);
    sockets[0].open();
    sockets[0].receive({ type: "connected", playerId: "p", channels: ["world:global"] });
    const room = (part: string) => sockets.filter(({ url }) => url.includes(part)).at(-1)!;
    const seen = (socket: FakeSocket) =>
      socket.sent
        .map((data) => JSON.parse(data) as { type: string; device?: unknown })
        .filter(({ type }) => type === "room:seen");
    const DEVICE = "11111111-1111-4111-8111-111111111111";

    // Seen before its socket opened: told once it opens.
    client.setSeenRoom({ zoneId: "world:global", device: DEVICE });
    expect(seen(room("world"))).toEqual([]);
    room("world").open();
    expect(seen(room("world"))).toEqual([{ type: "room:seen", device: DEVICE }]);
    // The same again tells nothing.
    client.setSeenRoom({ zoneId: "world:global", device: DEVICE });
    expect(seen(room("world"))).toHaveLength(1);

    // Another room shown: the one left hears it is no longer seen.
    room("slot").open();
    client.setSeenRoom({ zoneId: lobby, device: DEVICE });
    expect(seen(room("world")).at(-1)).toEqual({ type: "room:seen", device: null });
    expect(seen(room("slot"))).toEqual([{ type: "room:seen", device: DEVICE }]);

    // Its socket drops and opens again: the new socket hears it, as the room forgot it with the old one.
    room("slot").drop();
    vi.advanceTimersByTime(1_000);
    room("slot").open();
    expect(seen(room("slot"))).toEqual([{ type: "room:seen", device: DEVICE }]);

    // Nothing shown (the page hidden, chat closed): the room hears it.
    client.setSeenRoom(null);
    expect(seen(room("slot")).at(-1)).toEqual({ type: "room:seen", device: null });
  });

  it("names the room an error came from: a room's refusal is that room's", () => {
    const lobby = "slot:0x1:blitz-1630";
    const { sockets, messages } = connect([lobby]);
    sockets[0].open();
    sockets[0].receive({ type: "connected", playerId: "p", channels: [] });
    sockets.find(({ url }) => url.includes("slot"))!.receive({ type: "error", code: "rate_limited", message: "slow" });
    sockets[0].receive({ type: "error", code: "invalid_direct_payload", message: "bad" });
    expect(messages.filter(({ type }) => type === "error")).toEqual([
      { type: "error", code: "rate_limited", message: "slow", zoneId: lobby },
      { type: "error", code: "invalid_direct_payload", message: "bad" },
    ]);
  });

  it("stays closed once closed, and closes a socket still connecting only when it has opened", () => {
    const { client, sockets, closes, paths, reconnecting } = connect();
    client.close();
    // Closing a connecting socket at once is what a browser reports as an error for a mere cleanup.
    expect(sockets[0].closedByClient).toBe(false);
    sockets[0].open();
    expect(sockets[0].closedByClient).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(paths()).toEqual(["/api/chat/inbox"]);
    expect(closes).toEqual([]);
    expect(reconnecting()).toBe(0);
  });

  it("lets only the current inbox speak: a replaced socket's late close changes nothing", () => {
    const { client, sockets, closes, paths, reconnecting } = connect();
    sockets[0].open();
    // The inbox is closing; a message is sent, so a new inbox is opened for it at once.
    sockets[0].readyState = FakeSocket.CLOSING;
    client.send({ type: "direct:typing", payload: {} });
    expect(paths()).toEqual(["/api/chat/inbox", "/api/chat/inbox"]);
    sockets[1].open();
    expect(sockets[1].sent).toHaveLength(1);
    // The old socket finishes closing only now.
    sockets[0].drop();
    expect(closes).toEqual([]);
    expect(reconnecting()).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(paths()).toHaveLength(2);
  });
});

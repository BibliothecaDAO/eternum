import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GLOBAL_CHAT_CHANNEL_ID as GLOBAL, type RealtimeClientOptions } from "@bibliothecadao/types";

const transport = vi.hoisted(() => ({ options: undefined as RealtimeClientOptions | undefined, sent: vi.fn() }));

vi.mock("@bibliothecadao/types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/types")>()),
  RealtimeClient: class {
    constructor(options: RealtimeClientOptions) {
      transport.options = options;
    }
    close() {}
    send = transport.sent;
  },
}));

import { replyMetadata, replyOf } from "./reply";
import { useRealtimeChatStore } from "./store";

const answer = vi.fn<(url: string) => Promise<Response>>();
const chat = () => useRealtimeChatStore.getState();
const hear = (frame: { type: string; [key: string]: unknown }) =>
  transport.options!.onMessage!(frame, {} as MessageEvent);
const said = (id: string, playerId: string, metadata?: object) => ({
  id,
  zoneId: GLOBAL,
  sender: { playerId },
  content: `line ${id}`,
  createdAt: "2026-12-13T12:00:00.000Z",
  ...(metadata ? { metadata } : {}),
});
const arrives = (...line: Parameters<typeof said>) =>
  hear({ type: "world:message", zoneId: GLOBAL, message: said(...line) });
const remove = (...messageIds: string[]) => hear({ type: "world:removed", zoneId: GLOBAL, messageIds });
const shown = () => chat().worldZones[GLOBAL]!.messages.map(({ id }) => id);

const join = async (timedOutUntil?: number) => {
  chat().actions.initializeClient({ baseUrl: "https://chat.test", rooms: [GLOBAL] });
  await vi.waitFor(() => expect(chat().blockList).not.toBeNull());
  hear({ type: "connected", playerId: "0xa", channels: [GLOBAL], ...(timedOutUntil ? { timedOutUntil } : {}) });
  hear({ type: "joined:zone", zoneId: GLOBAL, canWrite: true });
  await vi.waitFor(() => expect(chat().worldZones[GLOBAL]!.isFetchingHistory).toBe(false));
};

beforeEach(() => {
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => answer(input instanceof Request ? input.url : String(input)));
  answer.mockImplementation(async (url) =>
    url.includes("/blocks")
      ? Response.json({ blocked: ["0xmuted"], version: 1 })
      : Response.json({ messages: [], nextCursor: null }),
  );
});
afterEach(() => {
  chat().actions.resetClient();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("drops a deleted message from the room, its unread and the replies that quote it", async () => {
  await join();
  arrives("read", "0xb");
  chat().actions.markZoneAsRead(GLOBAL);
  arrives("bad", "0xb");
  arrives("muted", "0xmuted");
  arrives("answer", "0xc", {
    ...replyMetadata({ id: "bad", playerId: "0xb", content: "line bad" }),
    place: "kept",
  });
  expect(chat().worldZones[GLOBAL]!.unreadCount).toBe(2);

  remove("bad", "read");
  expect(shown()).toEqual(["muted", "answer"]);
  expect(chat().worldZones[GLOBAL]!.unreadCount).toBe(1);
  const answer = chat().worldZones[GLOBAL]!.messages[1]!;
  expect(replyOf(answer.metadata)).toBeNull();
  expect(answer.metadata).toEqual({ place: "kept" });
});

it("reads the room again after a dropped connection even while an older page is on its way, which no longer counts", async () => {
  await join();
  answer.mockImplementationOnce(async () => Response.json({ messages: [said("bad", "0xb")], nextCursor: "older" }));
  hear({ type: "joined:zone", zoneId: GLOBAL, canWrite: true });
  await vi.waitFor(() => expect(shown()).toEqual(["bad"]));
  let arrive = (_: Response) => {};
  answer.mockImplementationOnce(() => new Promise((resolve) => (arrive = resolve)));
  const older = chat().actions.loadWorldHistory({ zoneId: GLOBAL, cursor: "older" });
  answer.mockImplementation(async () => Response.json({ messages: [said("good", "0xb")], nextCursor: "newer" }));
  hear({ type: "left:zone", zoneId: GLOBAL });
  hear({ type: "joined:zone", zoneId: GLOBAL, canWrite: true });
  await vi.waitFor(() => expect(shown()).toEqual(["good"]));
  arrive(Response.json({ messages: [said("oldest", "0xb")], nextCursor: null }));
  await older;
  expect(shown()).toEqual(["good"]);
  expect(chat().worldZones[GLOBAL]).toMatchObject({ lastFetchedCursor: "newer", isFetchingHistory: false });
});

it("never takes a first page asked before a dropped connection for the room as it is now", async () => {
  let arrive = (_: Response) => {};
  answer.mockImplementation(async (url) =>
    url.includes("/blocks") ? Response.json({ blocked: [], version: 1 }) : new Promise((resolve) => (arrive = resolve)),
  );
  chat().actions.initializeClient({ baseUrl: "https://chat.test", rooms: [GLOBAL] });
  hear({ type: "connected", playerId: "0xa", channels: [GLOBAL] });
  hear({ type: "joined:zone", zoneId: GLOBAL, canWrite: true });
  const before = arrive;
  hear({ type: "left:zone", zoneId: GLOBAL });
  hear({ type: "joined:zone", zoneId: GLOBAL, canWrite: true });
  expect(arrive).not.toBe(before);
  before(Response.json({ messages: [said("bad", "0xb"), said("good", "0xb")], nextCursor: null }));
  arrive(Response.json({ messages: [said("good", "0xb")], nextCursor: null }));
  await vi.waitFor(() => expect(shown()).toEqual(["good"]));
});

it("strips the quote of a deleted message from the lines still waiting for the block list", async () => {
  let blocks = (_: Response) => {};
  answer.mockImplementation(async (url) =>
    url.includes("/blocks")
      ? new Promise((resolve) => (blocks = resolve))
      : Response.json({ messages: [], nextCursor: null }),
  );
  chat().actions.initializeClient({ baseUrl: "https://chat.test", rooms: [GLOBAL] });
  hear({ type: "connected", playerId: "0xa", channels: [GLOBAL] });
  hear({ type: "joined:zone", zoneId: GLOBAL, canWrite: true });
  arrives("bad", "0xb");
  arrives("answer", "0xc", replyMetadata({ id: "bad", playerId: "0xb", content: "line bad" }));
  remove("bad");
  blocks(Response.json({ blocked: [], version: 1 }));
  await vi.waitFor(() => expect(shown()).toEqual(["answer"]));
  expect(replyOf(chat().worldZones[GLOBAL]!.messages[0]!.metadata)).toBeNull();
});

it("keeps a message deleted while the room's history was on its way out of the room", async () => {
  await join();
  let arrive = (_: Response) => {};
  answer.mockImplementationOnce(() => new Promise((resolve) => (arrive = resolve)));
  const reading = chat().actions.loadWorldHistory({ zoneId: GLOBAL });
  remove("bad");
  arrive(Response.json({ messages: [said("good", "0xb"), said("bad", "0xb")], nextCursor: null }));
  await reading;
  expect(shown()).toEqual(["good"]);
});

it("catches up with the room after a dropped connection: what was deleted goes, what was said comes", async () => {
  await join();
  const own = said("own", "0xa");
  answer.mockImplementation(async () =>
    Response.json({
      messages: [{ ...own, content: "sent as it dropped" }, said("missed", "0xc"), said("read", "0xb")],
      nextCursor: null,
    }),
  );
  arrives("read", "0xb");
  arrives("bad", "0xb");
  arrives("answer", "0xc", replyMetadata({ id: "bad", playerId: "0xb", content: "line bad" }));
  await chat().actions.sendWorldMessage(GLOBAL, { zoneId: GLOBAL, content: "sent as it dropped" });
  await chat().actions.sendWorldMessage(GLOBAL, { zoneId: GLOBAL, content: "never reached the room" });
  expect(chat().worldZones[GLOBAL]!.unreadCount).toBe(3);

  hear({ type: "left:zone", zoneId: GLOBAL });
  hear({ type: "joined:zone", zoneId: GLOBAL, canWrite: true });
  arrives("during", "0xc");
  await vi.waitFor(() => expect(chat().worldZones[GLOBAL]!.isFetchingHistory).toBe(false));
  const contents = chat().worldZones[GLOBAL]!.messages.map(({ content }) => content);
  expect(contents.toSorted()).toEqual([
    "line during",
    "line missed",
    "line read",
    "never reached the room",
    "sent as it dropped",
  ]);
  expect(chat().worldZones[GLOBAL]!.unreadCount).toBe(4);
});

it("shows after a dropped connection only what the room still has, the older lines as the player scrolls back", async () => {
  await join();
  const at = (id: string, minute: number) => ({
    ...said(id, "0xb"),
    createdAt: new Date(minute * 60_000).toISOString(),
  });
  for (const line of [at("old", 1), at("bad", 2), at("latest", 3)])
    hear({ type: "world:message", zoneId: GLOBAL, message: line });
  const cursor = at("latest", 3).createdAt;
  answer.mockImplementation(async (url) =>
    new URL(url).searchParams.get("cursor") === cursor
      ? Response.json({ messages: [at("old", 1)], nextCursor: null })
      : Response.json({ messages: [at("new", 4), at("latest", 3)], nextCursor: cursor }),
  );
  hear({ type: "left:zone", zoneId: GLOBAL });
  hear({ type: "joined:zone", zoneId: GLOBAL, canWrite: true });
  await vi.waitFor(() => expect(shown()).toEqual(["latest", "new"]));
  await chat().actions.loadWorldHistory({ zoneId: GLOBAL, cursor });
  expect(shown()).toEqual(["old", "latest", "new"]);
});

it("holds the player's timeout from the handshake, a new one and its end, and takes back what they sent", async () => {
  await join(5_000);
  expect(chat().timedOutUntil).toBe(5_000);
  hear({ type: "rooms:timeout", until: 9_000 });
  expect(chat().timedOutUntil).toBe(9_000);
  const until = Date.now() + 60_000;

  await chat().actions.sendWorldMessage(GLOBAL, { zoneId: GLOBAL, content: "too soon" });
  expect(chat().worldZones[GLOBAL]!.messages).toHaveLength(1);
  hear({ type: "error", zoneId: GLOBAL, code: "timed_out", message: "", until });
  expect(chat().timedOutUntil).toBe(until);
  expect(chat().worldZones[GLOBAL]!.messages).toEqual([]);
  expect(chat().roomRefusals).toEqual({});

  await chat().actions.sendWorldMessage(GLOBAL, { zoneId: GLOBAL, content: "unchecked" });
  hear({ type: "error", zoneId: GLOBAL, code: "not_sent", message: "" });
  expect(chat().roomRefusals).toEqual({ [GLOBAL]: "refused" });

  hear({ type: "rooms:timeout", until: null });
  expect(chat().timedOutUntil).toBeNull();
});

it("says a timed-out player's message was not sent when their device's clock reads the timeout as over", async () => {
  await join();
  await chat().actions.sendWorldMessage(GLOBAL, { zoneId: GLOBAL, content: "too soon" });
  hear({ type: "error", zoneId: GLOBAL, code: "timed_out", message: "", until: Date.now() - 1 });
  expect(chat().worldZones[GLOBAL]!.messages).toEqual([]);
  expect(chat().roomRefusals).toEqual({ [GLOBAL]: "refused" });
});

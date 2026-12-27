import { DatabaseSync } from "node:sqlite";
import { aspectChatRoom, GLOBAL_CHAT_CHANNEL_ID as GLOBAL, REPLY_METADATA_KEY } from "@bibliothecadao/types";
import { afterEach, beforeAll, expect, it } from "vitest";

import {
  buildWorkerBundle,
  migrationStatements,
  newStorage,
  objectStorage,
  ORIGIN,
  startWorker,
  testClock,
  vapidKeys,
  waitUntil,
} from "../workerd-harness";
import type { ChatInbox } from "./chat-inbox";

const SHARD = "https://shard-a.test";
const CHAIN_ID = "0xa";
const ASPECT_ROOM = aspectChatRoom(CHAIN_ID, 1, 2);
const HOUR_MS = 60 * 60 * 1000;

let bundle: string;
beforeAll(() => {
  bundle = buildWorkerBundle();
});

type Worker = Awaited<ReturnType<typeof startWorker>>;
type Frame = Record<string, unknown>;
type Player = Awaited<ReturnType<Worker["signInWithEmailCode"]>>;

const herald = (request: Request) => {
  const url = new URL(request.url);
  if (url.origin !== SHARD) return new Response("unexpected", { status: 599 });
  if (url.pathname === "/games")
    return Response.json({
      chain: CHAIN_ID,
      confirmed_block: 1,
      games: [
        { game_id: 1, name: "Season 1", mode: "frontier", status: "Live", player_state: null },
        { game_id: 2, name: "Season 0", mode: "frontier", status: "Settled", player_state: null },
      ],
    });
  const owner = url.searchParams.get("owner");
  return Response.json({
    game_id: "1",
    confirmed_block: 1,
    models: [
      { model: "Structure", rows: [{ key: "7", value: { entity_id: "7", owner } }] },
      { model: "HomeAspect", rows: [{ key: "7", value: { game_id: 1, home: "7", aspect: 2 } }] },
    ],
  });
};

const start = async (storage: string, clockOffset = 0) =>
  startWorker({
    bundle,
    storage,
    clockOffset,
    vapid: await vapidKeys(),
    outbound: herald,
    launchDirectory: () =>
      Response.json({ slots: [{ chainId: CHAIN_ID, slotId: 7, name: "blitz-noon", closesAt: "", closed: false }] }),
  });

const startWithPlayers = async (storage: string, startOver = start) => {
  const worker = await startOver(storage);
  await worker.db.batch(migrationStatements().map((statement) => worker.db.prepare(statement)));
  await worker.db
    .prepare(`INSERT INTO "shards" ("slot", "url", "chainId") VALUES (1, ?, ?)`)
    .bind(SHARD, CHAIN_ID)
    .run();
  const players: Player[] = [];
  for (const [index, name] of ["writer", "reader"].entries()) {
    const player = await worker.signInWithEmailCode(`${name}@realms.test`);
    await worker.db
      .prepare(`INSERT INTO "realms_accounts" ("address", "realmsId") VALUES (?, ?)`)
      .bind(`0xa${index}`, player.realmsId)
      .run();
    players.push(player);
  }
  return { worker, writer: players[0]!, reader: players[1]! };
};

const open = async (worker: Worker, player: Player, path: string, first: string) => {
  const { webSocket } = await worker.mf.dispatchFetch(`${ORIGIN}${path}`, {
    headers: { upgrade: "websocket", cookie: player.cookie, origin: ORIGIN },
  });
  const received: Frame[] = [];
  webSocket!.accept();
  webSocket!.addEventListener("message", (event) => received.push(JSON.parse(event.data as string)));
  const of = (type: string) => received.filter((frame) => frame.type === type);
  await waitUntil(() => of(first).length > 0, 5_000);
  return { of, send: (frame: object) => webSocket!.send(JSON.stringify(frame)) };
};

const openRoom = async (worker: Worker, player: Player, zoneId: string) => {
  const socket = await open(worker, player, `/api/chat/rooms/${encodeURIComponent(zoneId)}`, "joined:zone");
  const write = (content: string, metadata?: object) =>
    socket.send({ type: "world:publish", zoneId, payload: { zoneId, content, ...(metadata ? { metadata } : {}) } });
  const contents = () => socket.of("world:message").map(({ message }) => (message as { content: string }).content);
  return { ...socket, write, contents };
};

const openInbox = (worker: Worker, player: Player) => open(worker, player, "/api/chat/inbox", "connected");

const history = async (worker: Worker, player: Player, zoneId: string) => {
  const response = await worker.mf.dispatchFetch(`${ORIGIN}/api/chat/world?zoneId=${encodeURIComponent(zoneId)}`, {
    headers: { cookie: player.cookie },
  });
  return ((await response.json()) as { messages: { content: string; metadata?: object }[] }).messages;
};

let running: Worker | undefined;
afterEach(async () => {
  await running?.dispose();
  running = undefined;
});

it("deletes one message, or all of a player's in a room, for everyone connected, its history and the replies quoting it", async () => {
  const { worker, writer, reader } = await startWithPlayers(newStorage());
  running = worker;
  const [mine, theirs] = [await openRoom(worker, writer, GLOBAL), await openRoom(worker, reader, GLOBAL)];
  mine.write("the first");
  mine.write("the second");
  mine.write("the third");
  await waitUntil(() => theirs.contents().length === 3, 5_000);
  const [first, second, third] = theirs.of("world:message").map(({ message }) => (message as { id: string }).id);
  const quote = { id: first, playerId: writer.realmsId, excerpt: "the first" };
  theirs.write("an answer", { [REPLY_METADATA_KEY]: quote, pin: "kept" });
  await waitUntil(() => mine.contents().includes("an answer"), 5_000);

  const { messages } = await worker.chatModeration.room(GLOBAL);
  expect(messages.map(({ realmsId, text }) => [realmsId, text])).toEqual([
    [reader.realmsId, "an answer"],
    [writer.realmsId, "the third"],
    [writer.realmsId, "the second"],
    [writer.realmsId, "the first"],
  ]);

  expect((await worker.chatModeration.remove(GLOBAL, { id: first! })).map(({ text }) => text)).toEqual(["the first"]);
  const removed = { type: "world:removed", zoneId: GLOBAL, messageIds: [first] };
  await waitUntil(() => [mine, theirs].every(({ of }) => of("world:removed").length === 1), 5_000);
  expect([mine, theirs].map(({ of }) => of("world:removed"))).toEqual([[removed], [removed]]);
  expect((await history(worker, reader, GLOBAL)).map(({ content, metadata }) => [content, metadata])).toEqual([
    ["an answer", { pin: "kept" }],
    ["the third", undefined],
    ["the second", undefined],
  ]);

  const all = await worker.chatModeration.remove(GLOBAL, { realmsId: writer.realmsId });
  expect(all.map(({ text }) => text)).toEqual(["the second", "the third"]);
  await waitUntil(() => theirs.of("world:removed").length === 2, 5_000);
  expect(theirs.of("world:removed")[1]!.messageIds).toEqual([second, third]);
  expect((await history(worker, writer, GLOBAL)).map(({ content }) => content)).toEqual(["an answer"]);

  expect(await worker.chatModeration.remove(GLOBAL, { realmsId: writer.realmsId })).toEqual([]);
  expect(await worker.chatModeration.remove(GLOBAL, { id: first! })).toEqual([]);
  expect(theirs.of("world:removed")).toHaveLength(2);

  theirs.write("a late answer", { [REPLY_METADATA_KEY]: quote, pin: "kept" });
  await waitUntil(() => mine.contents().includes("a late answer"), 5_000);
  expect(mine.of("world:message").at(-1)!.message).toMatchObject({
    content: "a late answer",
    metadata: { pin: "kept" },
  });
  expect((await history(worker, reader, GLOBAL))[0]).toEqual(mine.of("world:message").at(-1)!.message);
});

it("deletes a player's many messages a hundred at a time, each once", async () => {
  const storage = newStorage();
  const first = await startWithPlayers(storage);
  running = first.worker;
  const { writer } = first;
  const room = await openRoom(first.worker, writer, GLOBAL);
  room.write("the first");
  await waitUntil(() => room.contents().length === 1, 5_000);
  const namespace = await first.worker.mf.getDurableObjectNamespace("CHAT_ROOM");
  const file = objectStorage(storage, "ChatRoom", namespace.idFromName(GLOBAL).toString());
  await first.worker.dispose();
  const db = new DatabaseSync(file);
  db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 149)
    INSERT INTO messages SELECT 'line-' || i, senderId, senderName, 'line ' || i, location, metadata, createdAt + i
      FROM messages, n`);
  db.close();

  running = await start(storage);
  const { chatModeration } = running;
  const deleted = [];
  for (const expected of [100, 50, 0]) {
    const batch = await chatModeration.remove(GLOBAL, { realmsId: writer.realmsId });
    expect(batch).toHaveLength(expected);
    deleted.push(...batch.map(({ id }) => id));
  }
  expect(new Set(deleted).size).toBe(150);
  expect((await chatModeration.room(GLOBAL)).messages).toEqual([]);
});

it("keeps a timed-out player from writing in every room, on every device, until the timeout is lifted", async () => {
  const { worker, writer, reader } = await startWithPlayers(newStorage());
  running = worker;
  const phone = { inbox: await openInbox(worker, writer), room: await openRoom(worker, writer, GLOBAL) };
  const laptop = { inbox: await openInbox(worker, writer), room: await openRoom(worker, writer, ASPECT_ROOM) };
  const readerInbox = await openInbox(worker, reader);
  const [global, aspect] = [await openRoom(worker, reader, GLOBAL), await openRoom(worker, reader, ASPECT_ROOM)];
  expect(phone.inbox.of("connected")[0]!.timedOutUntil).toBeNull();

  await worker.db.prepare(`UPDATE "user" SET name = 'Aldric' WHERE "realmsId" = ?`).bind(writer.realmsId).run();
  const given = (await worker.chatModeration.timeOut(writer.realmsId, 1))!;
  const timedOut = (await worker.chatModeration.timeOut(writer.realmsId, 24))!;
  expect(timedOut.until - given.until).toBeGreaterThanOrEqual(23 * HOUR_MS);
  expect(await worker.chatModeration.timedOut()).toEqual([{ realmsId: writer.realmsId, name: "Aldric", ...timedOut }]);
  for (const { inbox } of [phone, laptop]) {
    await waitUntil(() => inbox.of("rooms:timeout").length === 2, 5_000);
    expect(inbox.of("rooms:timeout").map(({ until }) => until)).toEqual([given.until, timedOut.until]);
  }

  const tablet = { inbox: await openInbox(worker, writer), room: await openRoom(worker, writer, GLOBAL) };
  expect(tablet.inbox.of("connected")[0]!.timedOutUntil).toBe(timedOut.until);
  for (const { room } of [phone, laptop, tablet]) {
    room.write("while timed out");
    await waitUntil(() => room.of("error").length === 1, 5_000);
    expect(room.of("error")[0]).toMatchObject({ code: "timed_out", until: timedOut.until });
  }
  phone.inbox.send({ type: "direct:message", payload: { recipientId: reader.realmsId, content: "in private" } });
  await waitUntil(() => readerInbox.of("direct:message").length === 1, 5_000);
  global.write("to them");
  await waitUntil(() => phone.room.contents().length === 1 && tablet.room.contents().length === 1, 5_000);
  expect(phone.room.contents()).toEqual(["to them"]);
  const reopened = await openRoom(worker, writer, GLOBAL);
  expect(reopened.of("joined:zone")[0]!.history).toMatchObject({ messages: [{ content: "to them" }] });

  await worker.chatModeration.liftTimeout(writer.realmsId);
  await worker.chatModeration.liftTimeout(writer.realmsId);
  await waitUntil(() => laptop.inbox.of("rooms:timeout").length === 4, 5_000);
  expect(laptop.inbox.of("rooms:timeout").at(-1)).toEqual({ type: "rooms:timeout", until: null });
  expect(await worker.chatModeration.timedOut()).toEqual([]);
  phone.room.write("back in Global");
  laptop.room.write("back with my Aspect");
  await waitUntil(() => global.contents().length === 2 && aspect.contents().length === 1, 5_000);
  expect([global.contents(), aspect.contents()]).toEqual([["to them", "back in Global"], ["back with my Aspect"]]);
});

it("ends a timeout by itself, for the player and on the operators' list", async () => {
  const storage = newStorage();
  const first = await startWithPlayers(storage);
  running = first.worker;
  const { writer } = first;
  const { until } = (await first.worker.chatModeration.timeOut(writer.realmsId, 1))!;
  await first.worker.dispose();

  const clock = testClock([
    { binding: "CHAT_ROOM", name: GLOBAL },
    { binding: "CHAT_INBOX", name: writer.realmsId },
  ]);
  running = await clock.start((clockOffset) => start(storage, clockOffset));
  expect((await running.chatModeration.timedOut()).map((player) => player.until)).toEqual([until]);
  await clock.advance(until - clock.now() + 1_000);
  const room = await openRoom(running, writer, GLOBAL);
  room.write("an hour later");
  await waitUntil(() => room.contents().length === 1, 5_000);
  expect(await running.chatModeration.timedOut()).toEqual([]);
});

it("posts nothing while the player's timeout cannot be read, and says the message was not sent", async () => {
  const storage = newStorage();
  const first = await startWithPlayers(storage);
  running = first.worker;
  const { writer, reader } = first;
  await openInbox(first.worker, writer);
  const namespace = await first.worker.mf.getDurableObjectNamespace("CHAT_INBOX");
  const file = objectStorage(storage, "ChatInbox", namespace.idFromName(writer.realmsId).toString());
  await first.worker.dispose();
  const db = new DatabaseSync(file);
  db.exec("ALTER TABLE room_timeout RENAME COLUMN until TO unreadable");
  db.close();

  running = await start(storage);
  const [mine, theirs] = [await openRoom(running, writer, GLOBAL), await openRoom(running, reader, GLOBAL)];
  mine.write("unchecked");
  await waitUntil(() => mine.of("error").length === 1, 5_000);
  expect(mine.of("error")[0]).toMatchObject({ code: "not_sent" });
  theirs.write("checked");
  await waitUntil(() => theirs.contents().length === 1, 5_000);
  expect((await history(running, reader, GLOBAL)).map(({ content }) => content)).toEqual(["checked"]);
});

it.each([GLOBAL, ASPECT_ROOM])(
  "posts no message holding a slur in %s and times its sender out of every room for 24 hours",
  async (spokenIn) => {
    const { worker, writer, reader } = await startWithPlayers(newStorage());
    running = worker;
    const inbox = await openInbox(worker, writer);
    const [mine, theirs] = [await openRoom(worker, writer, spokenIn), await openRoom(worker, reader, spokenIn)];
    const asked = Date.now();
    mine.write("you N1gg3r");
    await waitUntil(() => mine.of("error").length === 1, 10_000);
    const listed = await worker.chatModeration.timedOut();
    expect(listed.map(({ realmsId }) => realmsId)).toEqual([writer.realmsId]);
    const { until } = listed[0]!;
    expect(until - asked).toBeGreaterThanOrEqual(24 * HOUR_MS);
    expect(until - asked).toBeLessThan(25 * HOUR_MS);
    expect(mine.of("error")[0]).toMatchObject({ code: "timed_out", until });
    expect(inbox.of("rooms:timeout")).toEqual([{ type: "rooms:timeout", until }]);

    const elsewhere = await openRoom(worker, writer, spokenIn === GLOBAL ? ASPECT_ROOM : GLOBAL);
    elsewhere.write("hello");
    await waitUntil(() => elsewhere.of("error").length === 1, 5_000);
    theirs.write("Kike, the Rio Níger");
    await waitUntil(() => theirs.contents().length === 1, 5_000);
    expect((await history(worker, reader, spokenIn)).map(({ content }) => content)).toEqual(["Kike, the Rio Níger"]);

    await worker.chatModeration.liftTimeout(writer.realmsId);
    mine.write("sorry");
    await waitUntil(() => theirs.contents().length === 2, 5_000);
  },
);

it("posts no slur hidden beside a message's text, without timing out a player who may only quote it", async () => {
  const { worker, writer } = await startWithPlayers(newStorage());
  running = worker;
  const room = await openRoom(worker, writer, GLOBAL);
  room.send({
    type: "world:publish",
    zoneId: GLOBAL,
    payload: { zoneId: GLOBAL, content: "look", metadata: { replyTo: { excerpt: "\tnigger" } } },
  });
  await waitUntil(() => room.of("error").length === 1, 5_000);
  expect(room.of("error")[0]).toMatchObject({ code: "not_sent" });
  expect(await worker.chatModeration.timedOut()).toEqual([]);
  expect(await history(worker, writer, GLOBAL)).toEqual([]);
});

it("times no deleted account out, lets it hear nothing, and a deletion ends the timeout it held", async () => {
  const { worker, writer, reader } = await startWithPlayers(newStorage());
  running = worker;
  const room = await openRoom(worker, writer, GLOBAL);
  room.write("mine");
  await waitUntil(() => room.contents().length === 1, 5_000);
  await worker.chatModeration.timeOut(writer.realmsId, 720);
  const namespace = await worker.mf.getDurableObjectNamespace("CHAT_INBOX");
  const inbox = namespace.get(namespace.idFromName(writer.realmsId)) as unknown as Pick<ChatInbox, "forgetOwner">;
  await inbox.forgetOwner(writer.realmsId);
  const { webSocket } = await worker.mf.dispatchFetch(`${ORIGIN}/api/chat/rooms/${encodeURIComponent(GLOBAL)}`, {
    headers: { upgrade: "websocket", cookie: writer.cookie, origin: ORIGIN },
  });
  const heard: unknown[] = [];
  webSocket!.addEventListener("message", ({ data }) => heard.push(data));
  webSocket!.accept();
  const theirs = await openRoom(worker, reader, GLOBAL);
  expect(theirs.of("joined:zone")[0]!.history).toMatchObject({ messages: [{ content: "mine" }] });
  theirs.write("after");
  await waitUntil(() => theirs.contents().length === 1, 5_000);
  expect(heard).toEqual([]);
  expect(await worker.chatModeration.timedOut()).toEqual([]);
  expect(await worker.chatModeration.timeOut(writer.realmsId, 24)).toBeNull();
  expect(await worker.chatModeration.timedOut()).toEqual([]);
});

it("answers operators alone: no address and no frame lets a player delete, time out or lift", async () => {
  const { worker, writer, reader } = await startWithPlayers(newStorage());
  running = worker;
  const [room, inbox] = [await openRoom(worker, reader, GLOBAL), await openInbox(worker, writer)];
  room.write("still here");
  await waitUntil(() => room.contents().length === 1, 5_000);
  const timedOut = (await worker.chatModeration.timeOut(writer.realmsId, 24))!;
  const { id } = (await worker.chatModeration.room(GLOBAL)).messages[0]!;

  const body = JSON.stringify({ room: GLOBAL, id, realmsId: writer.realmsId, hours: 1, until: null });
  for (const method of ["rooms", "room", "remove", "timedOut", "timeOut", "liftTimeout"])
    for (const path of [`/api/chat/${method}`, `/api/chat/moderation/${method}`, `/api/actions/chat/${method}`]) {
      const response = await worker.mf.dispatchFetch(`${ORIGIN}${path}`, {
        method: "POST",
        headers: { cookie: writer.cookie, origin: ORIGIN, "content-type": "application/json" },
        body,
      });
      expect(response.status, path).toBe(404);
    }
  for (const type of ["rooms:timeout", "world:removed"]) {
    const frame = { type, zoneId: GLOBAL, until: null, messageIds: [id] };
    room.send(frame);
    inbox.send(frame);
  }
  await waitUntil(() => room.of("error").length === 2 && inbox.of("error").length === 2, 5_000);
  expect((await worker.chatModeration.room(GLOBAL)).messages.map(({ text }) => text)).toEqual(["still here"]);
  expect(await worker.chatModeration.timedOut()).toEqual([{ realmsId: writer.realmsId, name: null, ...timedOut }]);
});

it("lists the rooms open now: Global, each Aspect's of the running Season, and the Blitz lobbies", async () => {
  const { worker } = await startWithPlayers(newStorage());
  running = worker;
  expect(await worker.chatModeration.rooms()).toEqual([
    { id: GLOBAL, name: "Global" },
    { id: aspectChatRoom(CHAIN_ID, 1, 1), name: "Prowess, Season 1" },
    { id: ASPECT_ROOM, name: "Luminary, Season 1" },
    { id: aspectChatRoom(CHAIN_ID, 1, 3), name: "Havoc, Season 1" },
    { id: aspectChatRoom(CHAIN_ID, 1, 4), name: "Insight, Season 1" },
    { id: "slot:0xa:blitz-noon", name: "blitz-noon" },
  ]);
  await expect(worker.chatModeration.room("another:room")).rejects.toThrow("No such chat room");
});

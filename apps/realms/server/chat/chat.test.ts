import { beforeAll, expect, it } from "vitest";
import { encodeChainName } from "@realms-world/chain";
import { aspectChatRoom } from "@bibliothecadao/types";
import { hash } from "starknet";
import { response as abiResponse } from "../../../../packages/value-ledger/test-support/abi";
import { ledgerAbi, ledgerCall } from "../../../../packages/value-ledger/test-support/ledger-abi";

import {
  buildWorkerBundle,
  deviceKeys,
  migrationStatements,
  newStorage,
  ORIGIN,
  startWorker,
  vapidKeys,
  pause,
  waitUntil,
  WORKER_NAME,
} from "../workerd-harness";

/**
 * Chat as Cloudflare runs it: the Worker admits sockets by session and membership, rooms and inboxes are Durable
 * Objects, and the shard's Herald answers who plays which game. Billing cannot be measured locally; an idle room's cost
 * rests on the room using the hibernation API only, and eviction with hibernated sockets is exercised below.
 */
const SHARD = "https://shard-a.test";
const CHAIN_ID = "0xa";
const ROOM = `game:${CHAIN_ID}:1`;

let bundle: string;
beforeAll(() => {
  bundle = buildWorkerBundle({ "@realms-world/chain": new URL("./fixtures/chain.ts", import.meta.url).pathname });
});

type Worker = Awaited<ReturnType<typeof startWorker>>;

/** A new player in a browser, signed in with an emailed code. */
let players = 0;
const signIn = (worker: Worker) => worker.signInWithEmailCode(`player-${(players += 1)}@realms.test`);

/** A socket to a chat path, with every message it receives. */
const connect = async (worker: Worker, cookie: string, path: string, extraHeaders: Record<string, string> = {}) => {
  const response = await worker.mf.dispatchFetch(`${ORIGIN}${path}`, {
    headers: { ...extraHeaders, upgrade: "websocket", cookie, origin: ORIGIN },
  });
  const socket = response.webSocket;
  if (!socket) return { status: response.status, received: [] as Record<string, unknown>[] };
  socket.accept();
  const received: Record<string, unknown>[] = [];
  socket.addEventListener("message", (event) => received.push(JSON.parse(event.data as string)));
  return { status: response.status, socket, received };
};

const ofType = (received: Record<string, unknown>[], type: string) =>
  received.filter((message) => message.type === type);

it("checks current-wallet registration when opening a slot room, never per message or on hibernation", async () => {
  const registrations = new Set<string>();
  let ledgerReads = 0;
  let directoryReads = 0;
  let unavailable = false;
  const worker = await startWorker({
    bundle,
    storage: newStorage(),
    vapid: await vapidKeys(),
    outbound: async (request) => {
      const rpc = (await request.json()) as {
        id: number;
        method: string;
        params: {
          request: { contract_address: string; entry_point_selector: string; calldata: string[] };
          block_id: string;
        };
      };
      if (rpc.method === "starknet_chainId")
        return Response.json({ jsonrpc: "2.0", id: rpc.id, result: encodeChainName("SN_MAIN") });
      expect(rpc.method).toBe("starknet_call");
      expect(rpc.params.block_id).toBe("latest");
      expect(BigInt(rpc.params.request.contract_address)).toBe(0x123n);
      if (BigInt(rpc.params.request.entry_point_selector) === BigInt(hash.getSelectorFromName("get_slot"))) {
        return Response.json({
          jsonrpc: "2.0",
          id: rpc.id,
          result: abiResponse(ledgerAbi, "get_slot", {
            season_id: 1,
            exists: true,
            preset_id: 2,
            close: 100,
            end: 200,
            pool: { low: 500, high: 0 },
            registered_count: 1,
            cancelled: false,
          }),
        });
      }
      expect(BigInt(rpc.params.request.entry_point_selector)).toBe(
        BigInt(hash.getSelectorFromName("get_registration")),
      );
      ledgerReads += 1;
      if (unavailable) return new Response("ledger unavailable", { status: 503 });
      const wallet = rpc.params.request.calldata[2]!;
      expect(rpc.params.request.calldata.map(BigInt)).toEqual(
        ledgerCall("get_registration", { key: { shard: 10, slot_id: 7 }, owner: wallet }).map(BigInt),
      );
      const registered = registrations.has(BigInt(wallet).toString());
      return Response.json({
        jsonrpc: "2.0",
        id: rpc.id,
        result: abiResponse(ledgerAbi, "get_registration", {
          registered,
          sword: false,
          shield: false,
          sword_credit: false,
          shield_credit: false,
          paid: { low: registered ? 500 : 0, high: 0 },
          refundable: false,
          game_id: 0,
          registered_at: registered ? 90 : 0,
        }),
      });
    },
    launchDirectory: (request) => {
      directoryReads += 1;
      expect(new URL(request.url).searchParams.get("chainId")).toBe("0xa");
      const path = new URL(request.url).pathname;
      expect(path.startsWith("/api/slots/")).toBe(true);
      if (path === "/api/slots/missing") return new Response(null, { status: 404 });
      return Response.json({ name: "blitz-noon", chainId: "0xa", slotId: 7 });
    },
  });
  try {
    await worker.db.batch(migrationStatements().map((statement) => worker.db.prepare(statement)));
    const [player, observer] = [await signIn(worker), await signIn(worker)];
    await worker.db.prepare('UPDATE "user" SET "address" = ? WHERE "realmsId" = ?').bind("0xa1", player.realmsId).run();
    const room = "slot:0xa:blitz-noon";
    const path = `/api/chat/rooms/${encodeURIComponent(room)}`;
    expect((await connect(worker, "", path)).status).toBe(401);
    expect((await connect(worker, player.cookie, "/api/chat/rooms/slot%3A0xa%3Amissing")).status).toBe(404);
    expect((await connect(worker, player.cookie, "/api/chat/rooms/slot%3A0xa%3AInvalid")).status).toBe(400);
    expect((await connect(worker, player.cookie, "/api/chat/rooms/%FF")).status).toBe(400);
    const reader = await connect(worker, observer.cookie, path, {
      "x-realms-id": player.realmsId,
      "x-chat-can-write": "true",
    });
    await waitUntil(() => ofType(reader.received, "joined:zone").length > 0, 5_000);
    expect(ofType(reader.received, "joined:zone")[0]).toEqual({
      type: "joined:zone",
      zoneId: room,
      canWrite: false,
      history: { messages: [], nextCursor: null },
    });
    expect(ledgerReads).toBe(0);
    const unregistered = await connect(worker, player.cookie, path);
    await waitUntil(() => ofType(unregistered.received, "joined:zone").length > 0, 5_000);
    expect(ofType(unregistered.received, "joined:zone")[0]).toMatchObject({ canWrite: false });
    expect(ledgerReads).toBe(1);
    registrations.add(String(0xa1));
    const writer = await connect(worker, player.cookie, path);
    await waitUntil(() => ofType(writer.received, "joined:zone").length > 0, 5_000);
    expect(ofType(writer.received, "joined:zone")[0]).toMatchObject({ canWrite: true });
    expect(ledgerReads).toBe(2);
    const openedDirectoryReads = directoryReads;
    const send = (socket: { send(data: string): void }, content: string) =>
      socket.send(JSON.stringify({ type: "world:publish", zoneId: room, payload: { zoneId: room, content } }));
    send(reader.socket!, "forged permission");
    send(unregistered.socket!, "registration needs reconnect");
    await waitUntil(
      () => ofType(reader.received, "error").length > 0 && ofType(unregistered.received, "error").length > 0,
      5_000,
    );
    expect(ofType(reader.received, "error")[0]).toMatchObject({ code: "registration_required" });
    expect(ofType(unregistered.received, "error")[0]).toMatchObject({ code: "registration_required" });
    send(writer.socket!, "registered before close");
    await waitUntil(() => ofType(reader.received, "world:message").length > 0, 5_000);
    expect(ofType(reader.received, "world:message")[0]!.message).toMatchObject({
      content: "registered before close",
      sender: { playerId: player.realmsId },
      zoneId: room,
    });
    await worker.mf.unsafeEvictDurableObject(WORKER_NAME, "ChatRoom", { name: room, webSockets: "hibernate" });
    send(writer.socket!, "still admitted after hibernation");
    await waitUntil(() => ofType(reader.received, "world:message").length === 2, 5_000);
    expect(ofType(reader.received, "world:message")).toHaveLength(2);
    expect(ledgerReads).toBe(2);
    expect(directoryReads).toBe(openedDirectoryReads);
    await worker.db.prepare('UPDATE "user" SET "address" = ? WHERE "realmsId" = ?').bind("0xb2", player.realmsId).run();
    const changedWallet = await connect(worker, player.cookie, path);
    await waitUntil(() => ofType(changedWallet.received, "joined:zone").length > 0, 5_000);
    expect(ofType(changedWallet.received, "joined:zone")[0]).toMatchObject({ canWrite: false });
    unavailable = true;
    const failure = await worker.mf.dispatchFetch(`${ORIGIN}${path}`, {
      headers: { upgrade: "websocket", cookie: player.cookie, origin: ORIGIN },
    });
    expect(failure.status).toBe(503);
    expect(await failure.json()).toEqual({ error: "chat_membership_unavailable" });
    const readsBeforeHistory = ledgerReads;
    const history = await worker.mf.dispatchFetch(`${ORIGIN}/api/chat/world?zoneId=${encodeURIComponent(room)}`, {
      headers: { cookie: player.cookie },
    });
    expect(history.status).toBe(200);
    expect(
      ((await history.json()) as { messages: { content: string }[] }).messages.map(({ content }) => content),
    ).toEqual(["still admitted after hibernation", "registered before close"]);
    const olderHistory = await worker.mf.dispatchFetch(
      `${ORIGIN}/api/chat/world?zoneId=${encodeURIComponent(room)}&cursor=${encodeURIComponent(new Date(0).toISOString())}`,
      {
        headers: { cookie: player.cookie },
      },
    );
    expect(olderHistory.status).toBe(200);
    expect(ledgerReads).toBe(readsBeforeHistory);
  } finally {
    await worker.dispose();
  }
});

it("lets two players chat in their Blitz room, keeps its history, survives eviction, and refuses a stranger", async () => {
  const registered = new Set<string>();
  const worker = await startWorker({
    bundle,
    storage: newStorage(),
    vapid: await vapidKeys(),
    outbound: (request) => {
      const url = new URL(request.url);
      if (url.origin !== SHARD || url.pathname !== "/games") return new Response("unexpected", { status: 599 });
      const player = url.searchParams.get("player") ?? "";
      return Response.json({
        chain: CHAIN_ID,
        confirmed_block: 1,
        games: [
          {
            game_id: 1,
            name: "blitz-a",
            mode: "blitz",
            status: "Live",
            player_state: {
              registered: registered.has(player),
              settled: false,
              roster_wallet: registered.has(player) ? "0x123" : null,
              held_realm_id: null,
              has_home_source: false,
              taken_realm_ids: [],
              fragments: null,
              ancient_seal: false,
            },
          },
        ],
      });
    },
  });
  await worker.db.batch(migrationStatements().map((statement) => worker.db.prepare(statement)));
  await worker.db
    .prepare(`INSERT INTO "shards" ("slot", "url", "chainId") VALUES (1, ?, ?)`)
    .bind(SHARD, CHAIN_ID)
    .run();

  const [first, second, stranger] = [await signIn(worker), await signIn(worker), await signIn(worker)];
  for (const [player, address] of [
    [first, "0xa0"],
    [first, "0xa1"],
    [second, "0xb2"],
    [stranger, "0xc3"],
  ] as const) {
    await worker.db
      .prepare(`INSERT INTO "realms_accounts" ("address", "realmsId") VALUES (?, ?)`)
      .bind(address, player.realmsId)
      .run();
  }
  registered.add("0xa1").add("0xb2");

  expect((await connect(worker, stranger.cookie, `/api/chat/rooms/${encodeURIComponent(ROOM)}`)).status).toBe(403);

  const inbox = await connect(worker, first.cookie, "/api/chat/inbox");
  await waitUntil(() => ofType(inbox.received, "connected").length > 0, 5_000);
  expect(ofType(inbox.received, "connected")[0]!.channels).toEqual(["world:global", ROOM]);

  const one = await connect(worker, first.cookie, `/api/chat/rooms/${encodeURIComponent(ROOM)}`);
  const two = await connect(worker, second.cookie, `/api/chat/rooms/${encodeURIComponent(ROOM)}`);
  await waitUntil(() => ofType(one.received, "presence:update").length > 0, 5_000);
  expect(ofType(one.received, "presence:update")[0]!.player).toMatchObject({ playerId: second.realmsId });

  const publish = (content: string) =>
    one.socket!.send(
      JSON.stringify({
        type: "world:publish",
        zoneId: ROOM,
        payload: { zoneId: ROOM, content },
        clientMessageId: content,
      }),
    );
  publish("   ");
  await waitUntil(() => ofType(one.received, "error").length > 0, 5_000);
  expect(ofType(one.received, "error")[0]).toEqual({
    type: "error",
    code: "invalid_world_payload",
    message: "Invalid message for this room.",
  });
  publish("  hold the ford  ");
  await waitUntil(() => ofType(two.received, "world:message").length > 0, 5_000);
  expect(ofType(two.received, "world:message")[0]!.message).toMatchObject({
    content: "hold the ford",
    sender: { playerId: first.realmsId },
  });

  two.socket!.close();
  const history = (await (
    await worker.mf.dispatchFetch(`${ORIGIN}/api/chat/world?zoneId=${encodeURIComponent(ROOM)}`, {
      headers: { cookie: second.cookie },
    })
  ).json()) as { messages: { content: string }[] };
  expect(history.messages.map((message) => message.content)).toEqual(["hold the ford"]);

  const back = await connect(worker, second.cookie, `/api/chat/rooms/${encodeURIComponent(ROOM)}`);
  await waitUntil(() => ofType(back.received, "presence:sync").length > 0, 5_000);
  await worker.mf.unsafeEvictDurableObject(WORKER_NAME, "ChatRoom", { name: ROOM, webSockets: "hibernate" });
  publish("the room woke");
  await waitUntil(() => ofType(back.received, "world:message").length > 0, 5_000);
  expect(ofType(back.received, "world:message")[0]!.message).toMatchObject({ content: "the room woke" });

  const secondInbox = await connect(worker, second.cookie, "/api/chat/inbox");
  await waitUntil(() => ofType(secondInbox.received, "connected").length > 0, 5_000);
  inbox.socket!.send(
    JSON.stringify({ type: "direct:message", payload: { recipientId: second.realmsId, content: " " } }),
  );
  await waitUntil(() => ofType(inbox.received, "error").length > 0, 5_000);
  expect(ofType(inbox.received, "error")[0]).toEqual({
    type: "error",
    code: "invalid_direct_payload",
    message: "Invalid direct message.",
  });
  inbox.socket!.send(
    JSON.stringify({ type: "direct:message", payload: { recipientId: second.realmsId, content: "  meet at dawn  " } }),
  );
  await waitUntil(() => ofType(secondInbox.received, "direct:message").length > 0, 5_000);
  const direct = ofType(secondInbox.received, "direct:message")[0]!.message as { threadId: string; content: string };
  expect(direct.content).toBe("meet at dawn");
  const thread = (await (
    await worker.mf.dispatchFetch(`${ORIGIN}/api/chat/dm/threads/${encodeURIComponent(direct.threadId)}/messages`, {
      headers: { cookie: second.cookie },
    })
  ).json()) as { messages: { content: string }[] };
  expect(thread.messages.map((message) => message.content)).toEqual(["meet at dawn"]);

  await waitUntil(() => ofType(inbox.received, "direct:message").length === 1, 5_000);
  const typing = { threadId: direct.threadId, playerId: first.realmsId, isTyping: true };
  inbox.socket!.send(JSON.stringify({ type: "direct:typing", payload: { ...typing, isTyping: "true" } }));
  inbox.socket!.send(JSON.stringify({ type: "direct:typing", payload: { ...typing, extra: "strip" } }));
  await waitUntil(() => ofType(secondInbox.received, "direct:typing").length > 0, 5_000);
  expect(ofType(secondInbox.received, "direct:typing")).toEqual([{ type: "direct:typing", typing }]);

  const receipt = {
    threadId: direct.threadId,
    messageId: "read-message",
    readerId: second.realmsId,
    readAt: "2024-02-29T12:00+01:00",
  };
  secondInbox.socket!.send(
    JSON.stringify({ type: "direct:read", payload: { ...receipt, readAt: "2023-02-29T12:00Z" } }),
  );
  secondInbox.socket!.send(JSON.stringify({ type: "direct:read", payload: { ...receipt, extra: "strip" } }));
  await waitUntil(() => ofType(inbox.received, "direct:read").length > 0, 5_000);
  expect(ofType(inbox.received, "direct:read")).toEqual([{ type: "direct:read", receipt }]);

  await worker.dispose();
});

it("gives each Aspect of a Season game its room, read and written by its members only", async () => {
  const room = aspectChatRoom(CHAIN_ID, 1, 2);
  const aspectOf = new Map([
    ["0xa1", 2],
    ["0xb2", 2],
    ["0xc3", 3],
  ]);
  const worker = await startWorker({
    bundle,
    storage: newStorage(),
    vapid: await vapidKeys(),
    outbound: (request) => {
      const url = new URL(request.url);
      if (url.origin === SHARD && url.pathname === "/games")
        return Response.json({
          chain: CHAIN_ID,
          confirmed_block: 1,
          games: [
            { game_id: 1, name: "season", mode: "frontier", status: "Live", player_state: null },
            { game_id: 2, name: "unread", mode: "frontier", status: "Live", player_state: null },
          ],
        });
      if (url.origin === SHARD && url.pathname === "/games/1/snapshot") {
        const owner = url.searchParams.get("owner") ?? "";
        const aspect = aspectOf.get(owner);
        return Response.json({
          game_id: "1",
          confirmed_block: 1,
          models: [
            { model: "Structure", rows: aspect ? [{ key: "7", value: { entity_id: "7", owner } }] : [] },
            { model: "HomeAspect", rows: aspect ? [{ key: "7", value: { game_id: 1, home: "7", aspect } }] : [] },
          ],
        });
      }
      return new Response("unexpected", { status: 599 });
    },
  });
  await worker.db.batch(migrationStatements().map((statement) => worker.db.prepare(statement)));
  await worker.db
    .prepare(`INSERT INTO "shards" ("slot", "url", "chainId") VALUES (1, ?, ?)`)
    .bind(SHARD, CHAIN_ID)
    .run();
  const [first, second, rival] = [await signIn(worker), await signIn(worker), await signIn(worker)];
  for (const [player, address] of [
    [first, "0xa1"],
    [second, "0xb2"],
    [rival, "0xc3"],
  ] as const) {
    await worker.db
      .prepare(`INSERT INTO "realms_accounts" ("address", "realmsId") VALUES (?, ?)`)
      .bind(address, player.realmsId)
      .run();
  }

  const inbox = await connect(worker, first.cookie, "/api/chat/inbox");
  await waitUntil(() => ofType(inbox.received, "connected").length > 0, 5_000);
  expect(ofType(inbox.received, "connected")[0]!.channels).toEqual(["world:global", room]);
  const rivalInbox = await connect(worker, rival.cookie, "/api/chat/inbox");
  await waitUntil(() => ofType(rivalInbox.received, "connected").length > 0, 5_000);
  expect(ofType(rivalInbox.received, "connected")[0]!.channels).toEqual([
    "world:global",
    aspectChatRoom(CHAIN_ID, 1, 3),
  ]);

  expect((await connect(worker, rival.cookie, `/api/chat/rooms/${encodeURIComponent(room)}`)).status).toBe(403);
  const one = await connect(worker, first.cookie, `/api/chat/rooms/${encodeURIComponent(room)}`);
  const two = await connect(worker, second.cookie, `/api/chat/rooms/${encodeURIComponent(room)}`);
  await waitUntil(() => ofType(one.received, "presence:update").length > 0, 5_000);
  one.socket!.send(
    JSON.stringify({
      type: "world:publish",
      zoneId: room,
      payload: { zoneId: room, content: "hold the spire" },
      clientMessageId: "spire",
    }),
  );
  await waitUntil(() => ofType(two.received, "world:message").length > 0, 5_000);
  expect(ofType(two.received, "world:message")[0]!.message).toMatchObject({ content: "hold the spire" });
  const history = (cookie: string) =>
    worker.mf.dispatchFetch(`${ORIGIN}/api/chat/world?zoneId=${encodeURIComponent(room)}`, { headers: { cookie } });
  expect((await history(rival.cookie)).status).toBe(403);
  const read = (await (await history(second.cookie)).json()) as { messages: { content: string }[] };
  expect(read.messages.map((message) => message.content)).toEqual(["hold the spire"]);

  const openRoom = (cookie: string) => connect(worker, cookie, `/api/chat/rooms/${encodeURIComponent(room)}`);
  const back = await openRoom(second.cookie);
  await waitUntil(() => ofType(back.received, "joined:zone").length > 0, 5_000);
  expect(ofType(back.received, "joined:zone")[0]!.history).toEqual(read);
  expect(await openRoom(rival.cookie)).toEqual({ status: 403, received: [] });
  expect(await openRoom("")).toEqual({ status: 401, received: [] });

  aspectOf.set("0xb2", 3);
  expect(await openRoom(second.cookie)).toEqual({ status: 403, received: [] });
  expect((await history(second.cookie)).status).toBe(403);
  const moved = await connect(worker, second.cookie, "/api/chat/inbox");
  await waitUntil(() => ofType(moved.received, "connected").length > 0, 5_000);
  expect(ofType(moved.received, "connected")[0]!.channels).toEqual(["world:global", aspectChatRoom(CHAIN_ID, 1, 3)]);
  expect(
    (await connect(worker, first.cookie, `/api/chat/rooms/${encodeURIComponent(`aspect:${CHAIN_ID}:1:9`)}`)).status,
  ).toBe(400);

  await worker.dispose();
});

it("opens Global with its lines whatever Herald does, and says when it could not read the player's rooms", async () => {
  let heraldReads = 0;
  const worker = await startWorker({
    bundle,
    storage: newStorage(),
    vapid: await vapidKeys(),
    outbound: () => {
      heraldReads += 1;
      return new Response("down", { status: 503 });
    },
  });
  await worker.db.batch(migrationStatements().map((statement) => worker.db.prepare(statement)));
  await worker.db
    .prepare(`INSERT INTO "shards" ("slot", "url", "chainId") VALUES (1, ?, ?)`)
    .bind(SHARD, CHAIN_ID)
    .run();
  const player = await signIn(worker);
  await worker.db
    .prepare(`INSERT INTO "realms_accounts" ("address", "realmsId") VALUES ('0xa1', ?)`)
    .bind(player.realmsId)
    .run();
  const path = "/api/chat/rooms/world%3Aglobal";
  const room = await connect(worker, player.cookie, path);
  await waitUntil(() => ofType(room.received, "joined:zone").length > 0, 5_000);
  room.socket!.send(
    JSON.stringify({
      type: "world:publish",
      zoneId: "world:global",
      payload: { zoneId: "world:global", content: "hi" },
    }),
  );
  await waitUntil(() => ofType(room.received, "world:message").length > 0, 5_000);
  const again = await connect(worker, player.cookie, path);
  await waitUntil(() => ofType(again.received, "joined:zone").length > 0, 5_000);
  expect(ofType(again.received, "joined:zone")[0]!.history).toMatchObject({ messages: [{ content: "hi" }] });
  expect(heraldReads).toBe(0);

  const inbox = await connect(worker, player.cookie, "/api/chat/inbox");
  await waitUntil(() => ofType(inbox.received, "connected").length > 0, 5_000);
  expect(ofType(inbox.received, "connected")[0]).toMatchObject({ channels: ["world:global"], channelsUnread: true });
  expect(heraldReads).toBeGreaterThan(0);
  await worker.dispose();
});

it("answers a page opened before the last deploy, which asks for a room's first lines after it joined", async () => {
  const worker = await startWorker({
    bundle,
    storage: newStorage(),
    vapid: await vapidKeys(),
    outbound: () => new Response("unexpected", { status: 599 }),
  });
  await worker.db.batch(migrationStatements().map((statement) => worker.db.prepare(statement)));
  const player = await signIn(worker);
  const zoneId = "world:global";
  const inbox = await connect(worker, player.cookie, "/api/chat/inbox");
  await waitUntil(() => ofType(inbox.received, "connected").length > 0, 5_000);
  expect(ofType(inbox.received, "connected")[0]).toMatchObject({ playerId: player.realmsId, channels: [zoneId] });
  const room = await connect(worker, player.cookie, `/api/chat/rooms/${encodeURIComponent(zoneId)}`);
  await waitUntil(() => ofType(room.received, "joined:zone").length > 0, 5_000);
  for (const content of ["one", "two", "three"])
    room.socket!.send(JSON.stringify({ type: "world:publish", zoneId, payload: { zoneId, content } }));
  await waitUntil(() => ofType(room.received, "world:message").length === 3, 5_000);
  const page = async (query: string) =>
    (await (
      await worker.mf.dispatchFetch(`${ORIGIN}/api/chat/world?zoneId=${encodeURIComponent(zoneId)}${query}`, {
        headers: { cookie: player.cookie },
      })
    ).json()) as { messages: { content: string }[]; nextCursor: string | null };
  const first = await page("&limit=50");
  expect(first.messages.map(({ content }) => content).toSorted()).toEqual(["one", "three", "two"]);
  expect(first.nextCursor).toBeNull();
  await worker.dispose();
});

it("drops a blocked player's direct messages before socket and push, and delivers again after unblocking", async () => {
  const PUSH_ENDPOINT = "https://fcm.googleapis.com/fcm/send/blocking-device";
  const pushes: string[] = [];
  const worker = await startWorker({
    bundle,
    storage: newStorage(),
    vapid: await vapidKeys(),
    outbound: (request) => {
      if (request.url === PUSH_ENDPOINT) pushes.push(request.url);
      return new Response(null, { status: request.url === PUSH_ENDPOINT ? 201 : 599 });
    },
  });
  await worker.db.batch(migrationStatements().map((statement) => worker.db.prepare(statement)));
  const [sender, recipient] = [await signIn(worker), await signIn(worker)];
  const device = await deviceKeys();
  await worker.db.batch([
    worker.db
      .prepare(`INSERT INTO "notification_preferences" ("owner", "choices", "revision") VALUES (?, '{}', 1)`)
      .bind(recipient.realmsId),
    worker.db
      .prepare(
        `INSERT INTO "notification_push_subscriptions" ("id", "owner", "endpoint", "p256dh", "auth", "revocationHash", "directMessagesEnabledAt", "createdAt") VALUES ('device-1', ?, ?, ?, ?, 'x', ?, ?)`,
      )
      .bind(recipient.realmsId, PUSH_ENDPOINT, device.p256dh, device.auth, Date.now(), Date.now()),
  ]);
  const blocks = (method: string, path = "", body?: unknown) =>
    worker.mf
      .dispatchFetch(`${ORIGIN}/api/chat/blocks${path}`, {
        method,
        headers: { cookie: recipient.cookie, origin: ORIGIN, "content-type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
      .then((response) => response.json() as Promise<{ blocked: string[]; version: number }>);
  // Every answer is the list with its version, which rises with each change and only then.
  expect(await blocks("GET")).toEqual({ blocked: [], version: 0 });
  expect(await blocks("POST", "", { realmsId: sender.realmsId })).toEqual({ blocked: [sender.realmsId], version: 1 });
  expect(await blocks("POST", "", { realmsId: sender.realmsId })).toEqual({ blocked: [sender.realmsId], version: 1 });
  expect(await blocks("GET")).toEqual({ blocked: [sender.realmsId], version: 1 });

  const outbox = await connect(worker, sender.cookie, "/api/chat/inbox");
  await waitUntil(() => ofType(outbox.received, "connected").length > 0, 5_000);
  const send = (content: string) =>
    outbox.socket!.send(
      JSON.stringify({ type: "direct:message", payload: { recipientId: recipient.realmsId, content } }),
    );
  const echoes = () => ofType(outbox.received, "direct:message").length;

  // Blocked, with the recipient's socket open and then with only its device: nothing arrives, and the sender sees the
  // same echo it always does.
  const inbox = await connect(worker, recipient.cookie, "/api/chat/inbox");
  await waitUntil(() => ofType(inbox.received, "connected").length > 0, 5_000);
  send("are you there");
  await waitUntil(() => echoes() >= 1, 5_000);
  inbox.socket!.close();
  send("answer me");
  await waitUntil(() => echoes() >= 2, 5_000);
  await pause(1_500);
  expect(echoes()).toBe(2);
  expect(ofType(inbox.received, "direct:message")).toEqual([]);
  expect(pushes).toEqual([]);

  expect(await blocks("DELETE", `/${encodeURIComponent(sender.realmsId)}`)).toEqual({ blocked: [], version: 2 });
  expect(await blocks("DELETE", `/${encodeURIComponent(sender.realmsId)}`)).toEqual({ blocked: [], version: 2 });
  send("sorry");
  await waitUntil(() => pushes.length >= 1, 10_000);
  expect(pushes).toEqual([PUSH_ENDPOINT]);
  const reopened = await connect(worker, recipient.cookie, "/api/chat/inbox");
  await waitUntil(() => ofType(reopened.received, "connected").length > 0, 5_000);
  send("hello again");
  await waitUntil(() => ofType(reopened.received, "direct:message").length > 0, 5_000);
  expect(ofType(reopened.received, "direct:message")[0]!.message).toMatchObject({ content: "hello again" });

  // Blocked again, the conversation is still listed at the next handshake: the client hides it by the block list.
  expect(await blocks("POST", "", { realmsId: sender.realmsId })).toEqual({ blocked: [sender.realmsId], version: 3 });
  const later = await connect(worker, recipient.cookie, "/api/chat/inbox");
  await waitUntil(() => ofType(later.received, "connected").length > 0, 5_000);
  const [greeting] = ofType(later.received, "connected");
  const listed = (greeting?.threads ?? []) as { lastMessage: { content: string } | null }[];
  expect(listed.map((entry) => entry.lastMessage?.content)).toEqual(["hello again"]);

  await worker.dispose();
});

it("tells a player mentioned in Global on each device not showing them the room, never from a player they muted", async () => {
  const DESKTOP = "https://fcm.googleapis.com/fcm/send/mention-desktop";
  const PHONE = "https://fcm.googleapis.com/fcm/send/mention-phone";
  const [DESKTOP_ID, PHONE_ID] = [crypto.randomUUID(), crypto.randomUUID()];
  const pushes: string[] = [];
  const worker = await startWorker({
    bundle,
    storage: newStorage(),
    vapid: await vapidKeys(),
    outbound: (request) => {
      const device = [DESKTOP, PHONE].includes(request.url);
      if (device) pushes.push(request.url);
      return new Response(null, { status: device ? 201 : 599 });
    },
  });
  await worker.db.batch(migrationStatements().map((statement) => worker.db.prepare(statement)));
  const [sender, mentioned] = [await signIn(worker), await signIn(worker)];
  const [desktop, phone] = [await deviceKeys(), await deviceKeys()];
  const device = (id: string, endpoint: string, keys: { p256dh: string; auth: string }) =>
    worker.db
      .prepare(
        `INSERT INTO "notification_push_subscriptions" ("id", "owner", "endpoint", "p256dh", "auth", "revocationHash", "directMessagesEnabledAt", "createdAt") VALUES (?, ?, ?, ?, ?, 'x', ?, ?)`,
      )
      .bind(id, mentioned.realmsId, endpoint, keys.p256dh, keys.auth, Date.now(), Date.now());
  await worker.db.batch([
    worker.db.prepare('UPDATE "user" SET "name" = ? WHERE "realmsId" = ?').bind("Ser Ada", sender.realmsId),
    worker.db.prepare('UPDATE "user" SET "name" = ? WHERE "realmsId" = ?').bind("Isolde", mentioned.realmsId),
    worker.db
      .prepare(`INSERT INTO "notification_preferences" ("owner", "choices", "revision") VALUES (?, '{}', 1)`)
      .bind(mentioned.realmsId),
    device(DESKTOP_ID, DESKTOP, desktop),
    device(PHONE_ID, PHONE, phone),
  ]);
  const GLOBAL = `/api/chat/rooms/${encodeURIComponent("world:global")}`;
  const room = await connect(worker, sender.cookie, GLOBAL);
  await waitUntil(() => ofType(room.received, "joined:zone").length > 0, 5_000);
  let said = 0;
  const say = async (content: string) => {
    room.socket?.send(
      JSON.stringify({ type: "world:publish", zoneId: "world:global", payload: { zoneId: "world:global", content } }),
    );
    said += 1;
    await waitUntil(() => ofType(room.received, "world:message").length >= said, 5_000);
  };
  /** The pushes since the last look, by device. */
  let seenPushes = 0;
  const newPushes = async (expected: number) => {
    await waitUntil(() => pushes.length >= seenPushes + expected, 10_000);
    await pause(500);
    const fresh = [...pushes.slice(seenPushes)].sort();
    seenPushes = pushes.length;
    return fresh;
  };

  // Isolde's desktop has Global open in a background tab, showing nothing: both her devices are told.
  const tab = await connect(worker, mentioned.cookie, GLOBAL);
  await waitUntil(() => ofType(tab.received, "joined:zone").length > 0, 5_000);
  await say("@isolde hold the east gate");
  expect(await newPushes(2)).toEqual([DESKTOP, PHONE].sort());

  // No name a player holds, or the sender's own: nobody is told.
  await say("@Nobody here and @Ser Ada too");
  expect(await newPushes(0)).toEqual([]);

  // The desktop shows her Global now: only the phone is told.
  tab.socket?.send(JSON.stringify({ type: "room:seen", device: DESKTOP_ID }));
  // Its own socket: let the room take it before Ser Ada's next message, on another.
  await pause(300);
  await say("@Isolde are you there");
  expect(await newPushes(1)).toEqual([PHONE]);

  // The tab shows something else again: both are told.
  tab.socket?.send(JSON.stringify({ type: "room:seen", device: null }));
  // Its own socket: let the room take it before Ser Ada's next message, on another.
  await pause(300);
  await say("@Isolde still there?");
  expect(await newPushes(2)).toEqual([DESKTOP, PHONE].sort());

  // Having muted the sender: nobody is told.
  await worker.mf.dispatchFetch(`${ORIGIN}/api/chat/blocks`, {
    method: "POST",
    headers: { cookie: mentioned.cookie, origin: ORIGIN, "content-type": "application/json" },
    body: JSON.stringify({ realmsId: sender.realmsId }),
  });
  await say("@Isolde one more");
  expect(await newPushes(0)).toEqual([]);

  await worker.dispose();
});

it("counts unread on the server alone: the handshake lists conversations, and a read reaches every device", async () => {
  const worker = await startWorker({
    bundle,
    storage: newStorage(),
    vapid: await vapidKeys(),
    outbound: () => new Response(null, { status: 599 }),
  });
  await worker.db.batch(migrationStatements().map((statement) => worker.db.prepare(statement)));
  const [sender, recipient] = [await signIn(worker), await signIn(worker)];
  interface Thread {
    id: string;
    participants: string[];
    unreadCounts: Record<string, number>;
  }
  interface Listed {
    thread: Thread;
    lastMessage: { content: string; senderId: string } | null;
  }
  /** A device opening chat: its handshake, and every frame after it. */
  const open = async (player: { cookie: string }) => {
    const device = await connect(worker, player.cookie, "/api/chat/inbox");
    await waitUntil(() => ofType(device.received, "connected").length > 0, 5_000);
    return { ...device, listed: ofType(device.received, "connected")[0]!.threads as Listed[] };
  };
  const unreadOf = (thread: Thread) => thread.unreadCounts[recipient.realmsId];
  /** The thread as the last frame told this device after a read. */
  const told = (device: { received: Record<string, unknown>[] }) =>
    (ofType(device.received, "direct:thread").at(-1)?.thread as Thread | undefined) ?? null;

  // The recipient has never opened chat: two messages wait in their inbox.
  const outbox = await open(sender);
  for (const [content, sent] of [
    ["are you there", 1],
    ["hello?", 2],
  ] as const) {
    outbox.socket!.send(
      JSON.stringify({ type: "direct:message", payload: { recipientId: recipient.realmsId, content } }),
    );
    await waitUntil(() => ofType(outbox.received, "direct:message").length >= sent, 5_000);
    await pause(5);
  }
  const [first, second] = ofType(outbox.received, "direct:message").map(
    ({ message }) => message as { id: string; createdAt: string },
  );

  // A phone starting empty finds the conversation in its handshake: who, the last line, unread. A desktop opens too.
  const phone = await open(recipient);
  const desktop = await open(recipient);
  expect(phone.listed).toHaveLength(1);
  const [waiting] = phone.listed;
  expect(waiting!.thread.participants).toContain(sender.realmsId);
  expect(waiting!.lastMessage).toMatchObject({ content: "hello?", senderId: sender.realmsId });
  expect(unreadOf(waiting!.thread)).toBe(2);
  expect(unreadOf(desktop.listed[0]!.thread)).toBe(2);

  const readThrough = (message: { id: string }) =>
    phone.socket!.send(
      JSON.stringify({
        type: "direct:read",
        payload: {
          threadId: waiting!.thread.id,
          messageId: message.id,
          readerId: recipient.realmsId,
          readAt: new Date().toISOString(),
        },
      }),
    );
  const frames = (device: { received: Record<string, unknown>[] }) => ofType(device.received, "direct:thread").length;

  // The phone reads through the first only: both devices are told one is left.
  readThrough(first!);
  await waitUntil(() => frames(desktop) >= 1 && frames(phone) >= 1, 5_000);
  expect(unreadOf(told(phone)!)).toBe(1);
  expect(unreadOf(told(desktop)!)).toBe(1);

  // Then through the second, then the first again (a late receipt): read, and never back.
  readThrough(second!);
  readThrough(first!);
  await waitUntil(() => frames(desktop) >= 3, 5_000);
  expect(ofType(desktop.received, "direct:thread").map(({ thread }) => unreadOf(thread as Thread))).toEqual([1, 0, 0]);
  expect(unreadOf(told(phone)!)).toBe(0);

  // A reload finds it read.
  phone.socket!.close();
  const reloaded = await open(recipient);
  expect(unreadOf(reloaded.listed[0]!.thread)).toBe(0);

  // The answer is the conversation's last line for both, and nothing unread for the one who wrote it.
  reloaded.socket!.send(
    JSON.stringify({ type: "direct:message", payload: { recipientId: sender.realmsId, content: "yes, at dawn" } }),
  );
  await waitUntil(() => ofType(outbox.received, "direct:message").length >= 3, 5_000);
  const [senderLists, recipientLists] = [(await open(sender)).listed, (await open(recipient)).listed];
  expect(senderLists[0]!.lastMessage).toMatchObject({ content: "yes, at dawn", senderId: recipient.realmsId });
  expect(senderLists[0]!.thread.unreadCounts[sender.realmsId]).toBe(1);
  expect(recipientLists[0]!.lastMessage).toMatchObject({ content: "yes, at dawn" });
  expect(unreadOf(recipientLists[0]!.thread)).toBe(0);

  // The list is the handshake's: the route that listed it is gone.
  const route = await worker.mf.dispatchFetch(`${ORIGIN}/api/chat/dm/threads`, {
    headers: { cookie: recipient.cookie, origin: ORIGIN },
  });
  expect(route.status).toBe(404);

  await worker.dispose();
});

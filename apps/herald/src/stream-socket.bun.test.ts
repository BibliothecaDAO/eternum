import { expect, test } from "bun:test";
import { connect, type Socket } from "node:net";
import { randomBytes } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { GameStreamHub } from "./game-stream";
import { createStreamSocketHandlers, type HeraldSocketData } from "./request-guards";

const SNAPSHOT = {
  confirmed_block: 12,
  game_id: "1",
  models: [
    {
      model: "Structure",
      rows: Array.from({ length: 2_000 }, (_, index) => ({
        key: `0x${index.toString(16)}`,
        value: { game_id: "0x1" },
      })),
    },
  ],
};

interface WireFrame {
  compressed: boolean;
  wireBytes: number;
  text: string;
}

test("a game stream's snapshot leaves compressed, so a slow link hears it in a fraction of its size", async () => {
  const hub = new GameStreamHub("compressed-stream", { info: () => {} });
  const server = Bun.serve<HeraldSocketData>({
    port: 0,
    fetch: (request, bunServer) =>
      bunServer.upgrade(request, { data: { gameId: "1" } }) ? undefined : new Response(null, { status: 400 }),
    websocket: createStreamSocketHandlers({
      attach: (gameId, socket) =>
        hub.attach({
          gameId,
          socket,
          confirmedBlock: 12,
          preconfirmedBlock: null,
          snapshot: () => SNAPSHOT,
          overlay: () => [],
        }),
      detach: (session) => hub.detach(session),
      resume: (session, request) => hub.resume(session, request),
      selectActor: () => {},
    }),
  });
  try {
    const frames = await resumeOnTheWire(server.url, JSON.stringify({ type: "resume", epoch: "", seq: 0 }));
    const snapshot = frames.find((frame) => JSON.parse(frame.text).type === "snapshot")!;

    expect(JSON.parse(snapshot.text).rows).toEqual(SNAPSHOT.models[0].rows);
    expect(snapshot.compressed).toBe(true);
    expect(snapshot.wireBytes).toBeLessThan(Buffer.byteLength(snapshot.text) / 4);
  } finally {
    server.stop(true);
  }
});

test("a subscriber that stops reading is closed once its backlog passes the socket's limit, never kept open with frames dropped", async () => {
  const hub = new GameStreamHub("slow-reader", { info: () => {} });
  let detached = false;
  const server = Bun.serve<HeraldSocketData>({
    port: 0,
    fetch: (request, bunServer) =>
      bunServer.upgrade(request, { data: { gameId: "1" } }) ? undefined : new Response(null, { status: 400 }),
    websocket: createStreamSocketHandlers({
      attach: (gameId, socket) =>
        hub.attach({
          gameId,
          socket,
          confirmedBlock: 12,
          preconfirmedBlock: null,
          snapshot: () => SNAPSHOT,
          overlay: () => [],
        }),
      detach: (session) => {
        detached = true;
        hub.detach(session);
      },
      resume: (session, request) => hub.resume(session, request),
      selectActor: () => {},
    }),
  });
  try {
    const reader = await stoppedAfterSnapshot(server.url);
    for (let block = 13; block < 213 && !detached; block++) {
      const blob = randomBytes(200_000).toString("base64");
      hub.publishDiff("1", {
        block,
        del: [],
        preconfirmed: false,
        set: [{ key: "0x1", model: "Structure", value: { blob } }],
      });
      await Bun.sleep(1);
    }
    for (let wait = 0; wait < 100 && !detached; wait++) await Bun.sleep(10);

    expect(detached).toBe(true);
    reader.destroy();
  } finally {
    server.stop(true);
  }
});

async function stoppedAfterSnapshot(server: URL): Promise<Socket> {
  const socket = upgradedSocket(server);
  await readUntilSnapshotEnd(socket, JSON.stringify({ type: "resume", epoch: "", seq: 0 }));
  socket.pause();
  return socket;
}

async function resumeOnTheWire(server: URL, resume: string): Promise<WireFrame[]> {
  const socket = upgradedSocket(server);
  const received = await readUntilSnapshotEnd(socket, resume);
  socket.destroy();
  return received;
}

function upgradedSocket(server: URL): Socket {
  const socket = connect(Number(server.port), server.hostname);
  socket.write(
    [
      "GET /games/1 HTTP/1.1",
      `Host: ${server.host}`,
      "Upgrade: websocket",
      "Connection: Upgrade",
      "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
      "Sec-WebSocket-Version: 13",
      "Sec-WebSocket-Extensions: permessage-deflate",
      "",
      "",
    ].join("\r\n"),
  );
  return socket;
}

function readUntilSnapshotEnd(socket: Socket, resume: string): Promise<WireFrame[]> {
  return new Promise((resolve, reject) => {
    let pending = Buffer.alloc(0);
    let upgraded = false;
    const frames: WireFrame[] = [];
    socket.on("error", reject);
    socket.on("data", (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      if (!upgraded) {
        const end = pending.indexOf("\r\n\r\n");
        if (end < 0) return;
        if (!pending.subarray(0, end).toString().includes("permessage-deflate")) {
          return reject(new Error("the stream did not take permessage-deflate"));
        }
        upgraded = true;
        pending = pending.subarray(end + 4);
      }
      for (let frame = takeFrame(pending); frame; frame = takeFrame(pending)) {
        pending = pending.subarray(frame.wireBytes);
        frames.push(frame);
        const type = JSON.parse(frame.text).type;
        if (type === "hello") socket.write(maskedTextFrame(resume));
        if (type === "snapshot_end") return resolve(frames);
      }
    });
  });
}

function takeFrame(bytes: Buffer): WireFrame | null {
  if (bytes.length < 2) return null;
  const compressed = (bytes[0] & 0x40) !== 0;
  const shortLength = bytes[1] & 0x7f;
  const headerBytes = shortLength === 126 ? 4 : shortLength === 127 ? 10 : 2;
  if (bytes.length < headerBytes) return null;
  const payloadBytes =
    shortLength === 126 ? bytes.readUInt16BE(2) : shortLength === 127 ? Number(bytes.readBigUInt64BE(2)) : shortLength;
  const wireBytes = headerBytes + payloadBytes;
  if (bytes.length < wireBytes) return null;
  const payload = bytes.subarray(headerBytes, wireBytes);
  const text = compressed
    ? inflateRawSync(Buffer.concat([payload, Buffer.from([0x00, 0x00, 0xff, 0xff])])).toString()
    : payload.toString();
  return { compressed, wireBytes, text };
}

function maskedTextFrame(text: string): Buffer {
  const payload = Buffer.from(text);
  const mask = Buffer.from([0x11, 0x22, 0x33, 0x44]);
  const header = Buffer.from([0x81, 0x80 | payload.length]);
  return Buffer.concat([header, mask, payload.map((byte, index) => byte ^ mask[index % 4])]);
}

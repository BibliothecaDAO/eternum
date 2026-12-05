import { expect, test } from "bun:test";
import { createStreamSocketHandlers, type HeraldSocketData } from "./request-guards";

const SNAPSHOT_FRAME = JSON.stringify({
  type: "snapshot",
  model: "Structure",
  rows: Array.from({ length: 2_000 }, (_, index) => ({ key: `0x${index.toString(16)}`, value: { game_id: "0x1" } })),
});

test("a game stream's frames leave compressed, so a slow link hears a large snapshot frame in a fraction of its size", async () => {
  const live = {
    attach: (_gameId: string, socket: { send(data: string): unknown }) => {
      socket.send(SNAPSHOT_FRAME);
      return {} as never;
    },
    detach: () => {},
    resume: () => {},
    selectActor: () => {},
  };
  const server = Bun.serve<HeraldSocketData>({
    port: 0,
    fetch: (request, bunServer) =>
      bunServer.upgrade(request, { data: { gameId: "1" } }) ? undefined : new Response(null, { status: 400 }),
    websocket: createStreamSocketHandlers(live),
  });
  try {
    const client = new WebSocket(`ws://127.0.0.1:${server.port}/games/1`);
    const received = await new Promise<string>((resolve, reject) => {
      client.onmessage = ({ data }) => resolve(String(data));
      client.onerror = () => reject(new Error("the stream socket failed"));
    });
    expect(client.extensions).toContain("permessage-deflate");
    expect(received).toBe(SNAPSHOT_FRAME);
    client.close();
  } finally {
    server.stop(true);
  }
});

import { expect, test } from "bun:test";
import { nodeProvider } from "./node-provider";

test("a call the node is too busy to run is sent again until the node runs it", async () => {
  let sent = 0;
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const call = (await request.json()) as { id: number };
      return ++sent <= 2
        ? Response.json({ jsonrpc: "2.0", id: call.id, error: { code: -32009, message: "Server is busy" } })
        : Response.json({ jsonrpc: "2.0", id: call.id, result: ["0x7"] });
    },
  });
  try {
    const result = await nodeProvider(node.url.origin).callContract({
      contractAddress: "0x1",
      entrypoint: "vrf_public_key",
      calldata: [],
    });
    expect(result).toEqual(["0x7"]);
    expect(sent).toBe(3);
  } finally {
    node.stop(true);
  }
});

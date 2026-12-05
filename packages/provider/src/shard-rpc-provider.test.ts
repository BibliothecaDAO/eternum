import { describe, expect, it, vi } from "vitest";

// starknet binds the global fetch when it loads, so the stub must be in place before the import.
const fetch = vi.hoisted(() => {
  const fetch = vi.fn(
    async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 0, result: "0x534e5f5345504f4c4941" })),
  );
  globalThis.fetch = fetch;
  return fetch;
});

import { createShardRpcProvider } from "./index";

describe("createShardRpcProvider", () => {
  it("posts JSON-RPC as text/plain, a request the browser sends without a CORS preflight", async () => {
    await createShardRpcProvider("https://rpc.shard.test").getChainId();

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://rpc.shard.test");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "text/plain" });
    expect(JSON.parse(init.body as string).method).toBe("starknet_chainId");
  });

  it("fails a request the node never answers, so the game's entry does not wait on it forever", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    fetch.mockImplementationOnce(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) =>
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true }),
        ),
    );
    try {
      const read = createShardRpcProvider("https://rpc.hung.test").getChainId();
      const failed = expect(read).rejects.toThrow("no answer");
      expect(timeout).toHaveBeenCalledWith(15_000);
      controller.abort(new Error("no answer"));
      await failed;
    } finally {
      timeout.mockRestore();
    }
  });
});

import { describe, expect, it } from "vitest";

import { jsonRpcCall, JsonRpcRefusal } from "./json-rpc";

const answering =
  (response: Response, asked: RequestInit[] = []): typeof fetch =>
  async (_url, init) => {
    asked.push(init!);
    return response;
  };

describe("jsonRpcCall", () => {
  it("posts one call with redirects held back and returns its result", async () => {
    const asked: RequestInit[] = [];
    const fetchImpl = answering(
      Response.json({ jsonrpc: "2.0", id: 1, result: "0x2a" }),
      asked,
    );
    expect(
      await jsonRpcCall("https://rpc.test", "eth_chainId", [], fetchImpl),
    ).toBe("0x2a");
    expect(asked).toEqual([
      {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_chainId",
          params: [],
        }),
      },
    ]);
  });

  it("refuses a redirect and an HTTP failure", async () => {
    const redirect = new Response(null, {
      status: 302,
      headers: { location: "https://other.test" },
    });
    await expect(
      jsonRpcCall("https://rpc.test", "eth_chainId", [], answering(redirect)),
    ).rejects.toThrow("rpc_redirect_refused");
    await expect(
      jsonRpcCall(
        "https://rpc.test",
        "eth_chainId",
        [],
        answering(new Response(null, { status: 429 })),
      ),
    ).rejects.toThrow("rpc_http_429");
  });

  it("names the node's refusal by method and code, and an empty answer as a refusal without one", async () => {
    const refused = jsonRpcCall(
      "https://rpc.test",
      "starknet_getTransactionReceipt",
      {},
      answering(
        Response.json({
          jsonrpc: "2.0",
          id: 1,
          error: { code: 29, message: "Transaction hash not found" },
        }),
      ),
    );
    await expect(refused).rejects.toEqual(
      new JsonRpcRefusal("starknet_getTransactionReceipt", 29),
    );
    await expect(refused).rejects.toMatchObject({ code: 29 });
    await expect(
      jsonRpcCall(
        "https://rpc.test",
        "eth_call",
        [],
        answering(Response.json({ jsonrpc: "2.0", id: 1 })),
      ),
    ).rejects.toMatchObject({ method: "eth_call", code: undefined });
  });
});

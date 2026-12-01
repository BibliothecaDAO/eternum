import { expect, it, vi } from "vitest";
import { CosignerRefusal, CosignerWait, cosignerClient } from "./cosigner-client";

it("requests only exact payment terms from the independent host", async () => {
  const network = vi.fn<typeof fetch>(async () => Response.json({ r: "0x12", s: "0x34" }));
  const client = cosignerClient("https://cosigner.test", "token", network);
  expect(
    await client.pay(
      {
        chainId: "0x1",
        seasonId: 7,
        transactionHash: "0x123",
        realmsId: "0xa",
        confirmedAt: 1,
        amount: "6000000000000000000000",
        prizeRank: 1,
        prizeCount: 2,
      },
      "0xb",
    ),
  ).toEqual({ r: "0x12", s: "0x34" });
  expect(
    network.mock.calls.map(([url, options]) => ({
      url: String(url),
      headers: options?.headers,
      redirect: options?.redirect,
      body: JSON.parse(String(options?.body)),
    })),
  ).toEqual([
    {
      url: "https://cosigner.test/sign",
      headers: { authorization: "Bearer token", "content-type": "application/json" },
      redirect: "manual",
      body: {
        kind: "pay",
        shard: "0x1",
        season: 7,
        claim: "0x123",
        wallet: "0xb",
        amount: "6000000000000000000000",
        rank: 1,
        count: 2,
      },
    },
  ]);
});
it("asks for a race's total and one home's reward under their own kinds", async () => {
  const network = vi.fn<typeof fetch>(async () => Response.json({ r: "0x12", s: "0x34" }));
  const client = cosignerClient("https://cosigner.test", "token", network);
  await client.postRace({ shard: "0x1", season: 7, total: "30" });
  await client.payRace({ shard: "0x1", season: 7, home: "5", wallet: "0xb", amount: "10" });
  expect(network.mock.calls.map(([, options]) => JSON.parse(String(options?.body)))).toEqual([
    { kind: "race-post", shard: "0x1", season: 7, total: "30" },
    { kind: "race-pay", shard: "0x1", season: 7, home: "5", wallet: "0xb", amount: "10" },
  ]);
});
it.each([
  new Response(null, { status: 503 }),
  Response.json({ r: "0", s: "1" }),
  Response.json({ r: "1" }),
  Response.json(null),
])("refuses unavailable or malformed signatures", async (response) => {
  const client = cosignerClient("https://cosigner.test", "token", async () => response);
  await expect(client.postRace({ shard: "0x1", season: 7, total: "100" })).rejects.toThrow();
});
it("names a permanent refusal and a wallet wait the co-signer answers, and treats any other refusal as unavailable", async () => {
  const refusing = (response: Response) =>
    cosignerClient("https://cosigner.test", "token", async () => response).payRace({
      shard: "0x1",
      season: 7,
      home: "5",
      wallet: "0xb",
      amount: "10",
    });
  await expect(
    refusing(Response.json({ error: "cosigner_account_identity_changed" }, { status: 409 })),
  ).rejects.toEqual(new CosignerRefusal("cosigner_account_identity_changed"));
  await expect(refusing(Response.json({ error: "cosigner_wallet_differs" }, { status: 409 }))).rejects.toBeInstanceOf(
    CosignerRefusal,
  );
  await expect(
    refusing(Response.json({ error: "cosigner_wallet_change_waiting" }, { status: 409 })),
  ).rejects.toBeInstanceOf(CosignerWait);
  for (const response of [
    Response.json({ error: "cosigner_wallet_change_waiting" }, { status: 503 }),
    Response.json({ error: "cosigner_account_identity_changed" }, { status: 503 }),
    new Response("not json", { status: 409 }),
  ]) {
    const refusal = await refusing(response).catch((error: Error) => error);
    expect(refusal).not.toBeInstanceOf(CosignerRefusal);
    expect(refusal).toEqual(new Error("cosigner_unavailable"));
  }
});

import { describe, expect, it } from "vitest";
import { SOLANA_NATIVE_TOKEN, solanaPaymentRail, SPL_MEMO_PROGRAM_ID } from "@realms-world/chain";

import {
  normalizeSolanaSignature,
  readSolanaRecentBlockhash,
  lamportsFor,
  readSolanaQuoteNamer,
  readSolanaTransfer,
  readSolanaTreasuryPayments,
  readSolUsd,
  verifySolanaTransaction,
  type SolanaTransactionResult,
} from "./solana-payments";

const RAIL = solanaPaymentRail("production");
const PAYER = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const SIGNATURE = "5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW";
const QUOTE_ID = "quote-sol-1";

const buildSolanaTx = (overrides: Partial<SolanaTransactionResult> = {}): SolanaTransactionResult => ({
  blockTime: 1_234,
  meta: {
    err: null,
    preTokenBalances: [
      { accountIndex: 1, mint: RAIL.usdc, owner: PAYER, uiTokenAmount: { amount: "20000000" } },
      { accountIndex: 2, mint: RAIL.usdc, owner: RAIL.treasury, uiTokenAmount: { amount: "1000000" } },
    ],
    postTokenBalances: [
      { accountIndex: 1, mint: RAIL.usdc, owner: PAYER, uiTokenAmount: { amount: "10000000" } },
      { accountIndex: 2, mint: RAIL.usdc, owner: RAIL.treasury, uiTokenAmount: { amount: "11000000" } },
    ],
  },
  transaction: {
    message: {
      accountKeys: [{ pubkey: PAYER, signer: true }],
      instructions: [
        {
          program: "spl-memo",
          programId: SPL_MEMO_PROGRAM_ID,
          parsed: QUOTE_ID,
        },
      ],
    },
  },
  ...overrides,
});

describe("Solana mainnet USDC verification", () => {
  it("validates base58 Solana signatures", () => {
    expect(normalizeSolanaSignature(SIGNATURE)).toBe(SIGNATURE);
    expect(normalizeSolanaSignature("0x1234")).toBeNull();
    expect(normalizeSolanaSignature("short")).toBeNull();
  });

  it("confirms finalized SPL USDC transfer to treasury owner with exact quoteId memo on mainnet and staging devnet", () => {
    for (const rail of [RAIL, solanaPaymentRail("staging")]) {
      const tx = buildSolanaTx({
        meta: {
          err: null,
          preTokenBalances: [
            { accountIndex: 1, mint: rail.usdc, owner: PAYER, uiTokenAmount: { amount: "20000000" } },
            { accountIndex: 2, mint: rail.usdc, owner: rail.treasury, uiTokenAmount: { amount: "1000000" } },
          ],
          postTokenBalances: [
            { accountIndex: 1, mint: rail.usdc, owner: PAYER, uiTokenAmount: { amount: "10000000" } },
            { accountIndex: 2, mint: rail.usdc, owner: rail.treasury, uiTokenAmount: { amount: "11000000" } },
          ],
        },
      });
      expect(
        verifySolanaTransaction(tx, {
          token: rail.usdc,
          treasury: rail.treasury,
          quoteId: QUOTE_ID,
        }),
      ).toEqual({
        status: "confirmed",
        payer: PAYER,
        paidUnits: 10_000_000n,
        timestamp: 1_234,
      });
    }
  });

  it("refuses transactions with missing memo, wrong memo, wrong mint, or execution error", () => {
    expect(
      verifySolanaTransaction(buildSolanaTx(), {
        token: RAIL.usdc,
        treasury: RAIL.treasury,
        quoteId: "other-quote",
      }),
    ).toEqual({ status: "unmatched" });

    expect(
      verifySolanaTransaction(buildSolanaTx({ meta: { err: null, preTokenBalances: [], postTokenBalances: [] } }), {
        token: RAIL.usdc,
        treasury: RAIL.treasury,
        quoteId: "other-quote",
      }),
    ).toEqual({ status: "unrelated" });

    expect(
      verifySolanaTransaction(
        buildSolanaTx({
          meta: {
            err: { InstructionError: [0, "Custom"] },
            preTokenBalances: [],
            postTokenBalances: [],
          },
        }),
        { token: RAIL.usdc, treasury: RAIL.treasury, quoteId: QUOTE_ID },
      ),
    ).toEqual({ status: "reverted" });

    expect(
      verifySolanaTransaction(
        buildSolanaTx({
          meta: {
            err: null,
            preTokenBalances: [],
            postTokenBalances: [
              {
                accountIndex: 2,
                mint: "FakeMint11111111111111111111111111111111111",
                owner: RAIL.treasury,
                uiTokenAmount: { amount: "10000000" },
              },
            ],
          },
        }),
        { token: RAIL.usdc, treasury: RAIL.treasury, quoteId: QUOTE_ID },
      ),
    ).toEqual({ status: "unmatched" });
  });

  it("queries confirmed commitment with redirect manual, checks signature status before pending, and refuses redirects and non-2xx responses", async () => {
    const methods: string[] = [];
    const finalizedFetch: typeof fetch = async (_input, init) => {
      expect(init?.redirect).toBe("manual");
      const body = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
      methods.push(body.method);
      if (body.method === "getTransaction") {
        expect(body.params[1]).toMatchObject({ encoding: "jsonParsed", commitment: "confirmed" });
        return Response.json({ jsonrpc: "2.0", id: 1, result: null });
      }
      expect(body.method).toBe("getSignatureStatuses");
      expect(body.params).toEqual([[SIGNATURE], { searchTransactionHistory: true }]);
      return Response.json({ jsonrpc: "2.0", id: 1, result: { value: [null] } });
    };
    expect(
      await readSolanaTransfer({
        rpcUrl: "https://sol.example",
        token: RAIL.usdc,
        treasury: RAIL.treasury,
        quoteId: QUOTE_ID,
        signature: SIGNATURE,
        fetchImpl: finalizedFetch,
      }),
    ).toEqual({ status: "pending" });
    expect(methods).toEqual(["getTransaction", "getSignatureStatuses"]);

    for (const confirmationStatus of ["processed", "confirmed"] as const) {
      const confirmingFetch: typeof fetch = async (_input, init) => {
        expect(init?.redirect).toBe("manual");
        const body = JSON.parse(String(init?.body)) as { method: string };
        if (body.method === "getTransaction") return Response.json({ jsonrpc: "2.0", id: 1, result: null });
        return Response.json({
          jsonrpc: "2.0",
          id: 1,
          result: { value: [{ err: null, confirmationStatus }] },
        });
      };
      expect(
        await readSolanaTransfer({
          rpcUrl: "https://sol.example",
          token: RAIL.usdc,
          treasury: RAIL.treasury,
          quoteId: QUOTE_ID,
          signature: SIGNATURE,
          fetchImpl: confirmingFetch,
        }),
      ).toEqual({ status: "confirming" });
    }

    const failedStatusFetch: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { method: string };
      if (body.method === "getTransaction") return Response.json({ jsonrpc: "2.0", id: 1, result: null });
      return Response.json({
        jsonrpc: "2.0",
        id: 1,
        result: { value: [{ err: { InstructionError: [0, "Custom"] }, confirmationStatus: "confirmed" }] },
      });
    };
    expect(
      await readSolanaTransfer({
        rpcUrl: "https://sol.example",
        token: RAIL.usdc,
        treasury: RAIL.treasury,
        quoteId: QUOTE_ID,
        signature: SIGNATURE,
        fetchImpl: failedStatusFetch,
      }),
    ).toEqual({ status: "reverted" });

    const redirectFetch: typeof fetch = async () =>
      new Response(null, { status: 307, headers: { location: "https://evil.example" } });
    await expect(
      readSolanaTransfer({
        rpcUrl: "https://sol.example",
        token: RAIL.usdc,
        treasury: RAIL.treasury,
        quoteId: QUOTE_ID,
        signature: SIGNATURE,
        fetchImpl: redirectFetch,
      }),
    ).rejects.toThrow("solana_rpc_redirect_refused");

    const failingFetch: typeof fetch = async () => new Response("bad", { status: 503 });
    await expect(
      readSolanaTransfer({
        rpcUrl: "https://sol.example",
        token: RAIL.usdc,
        treasury: RAIL.treasury,
        quoteId: QUOTE_ID,
        signature: SIGNATURE,
        fetchImpl: failingFetch,
      }),
    ).rejects.toThrow("solana_rpc_http_503");

    const blockhash = "4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi";
    const blockhashFetch: typeof fetch = async (_input, init) => {
      expect(init?.redirect).toBe("manual");
      const body = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
      expect(body.method).toBe("getLatestBlockhash");
      expect(body.params).toEqual([{ commitment: "confirmed" }]);
      return Response.json({ jsonrpc: "2.0", id: 1, result: { value: { blockhash } } });
    };
    await expect(readSolanaRecentBlockhash("https://sol.example", blockhashFetch)).resolves.toBe(blockhash);
    await expect(readSolanaRecentBlockhash("https://sol.example", redirectFetch)).rejects.toThrow(
      "solana_rpc_redirect_refused",
    );
  });

  it("confirms native SOL by the treasury's lamport gain in a transaction carrying the quote's memo", () => {
    const native = buildSolanaTx({
      meta: { err: null, preBalances: [900_000_000, 5_000], postBalances: [849_995_000, 50_005_000] },
      transaction: {
        message: {
          accountKeys: [{ pubkey: PAYER, signer: true }, { pubkey: RAIL.treasury }],
          instructions: [{ program: "spl-memo", programId: SPL_MEMO_PROGRAM_ID, parsed: QUOTE_ID }],
        },
      },
    });
    const expected = { token: SOLANA_NATIVE_TOKEN, treasury: RAIL.treasury, quoteId: QUOTE_ID };
    expect(verifySolanaTransaction(native, expected)).toEqual({
      status: "confirmed",
      payer: PAYER,
      paidUnits: 50_000_000n,
      timestamp: 1_234,
    });
    expect(verifySolanaTransaction(native, { ...expected, quoteId: "another-quote" })).toEqual({ status: "unmatched" });
    expect(verifySolanaTransaction(buildSolanaTx(), expected)).toEqual({ status: "unmatched" });
  });

  it("prices dollars in lamports from the Pyth SOL/USD push feed, refusing another feed or a stale price", async () => {
    expect(lamportsFor(500, { price: 100n * 10n ** 8n, exponent: -8 })).toBe(50_000_000n);
    const recorded =
      "IvEjY51+9M1gMUcENA3t3zcf1CRyFI8kjp0abRpesqw6zYt/1dayQwHvDYtv2izrpB2hXUCV0do5Kg0vjtDGx7wPTPrIwoC1bb0VeqkBAAAA8wUbAAAAAAD4////t0ENawAAAAC2QQ1rAAAAABZBa6oBAAAAkTMiAAAAAAATyFocAAAAAAA=";
    const publishedAt = 1_796_030_903;
    const feed =
      (owner: string, data: string): typeof fetch =>
      async (_input, init) => {
        const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: [string] };
        expect([method, params[0]]).toEqual(["getAccountInfo", RAIL.solUsdFeed]);
        return Response.json({ jsonrpc: "2.0", id: 1, result: { value: { owner, data: [data, "base64"] } } });
      };
    const read = (owner: string, now: number, data = recorded) =>
      readSolUsd({ rpcUrl: "https://sol.example", feed: RAIL.solUsdFeed, now, fetchImpl: feed(owner, data) });
    const pyth = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";
    expect(await read(pyth, publishedAt + 60)).toEqual({ price: 7_138_317_757n, exponent: -8 });
    await expect(read(pyth, publishedAt + 7_201)).rejects.toThrow("sol_usd_feed_stale");
    await expect(read(PAYER, publishedAt + 60)).rejects.toThrow("sol_usd_feed_not_pyth");
    const otherFeed = Uint8Array.from(atob(recorded), (char) => char.charCodeAt(0));
    otherFeed[41] = 0;
    await expect(read(pyth, publishedAt + 60, btoa(String.fromCharCode(...otherFeed)))).rejects.toThrow(
      "sol_usd_feed_wrong_feed",
    );
  });
});

const answering = (answers: Record<string, (params: unknown[]) => unknown>) => {
  const asked: { method: string; params: unknown[] }[] = [];
  const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
    asked.push({ method, params });
    return Response.json({ jsonrpc: "2.0", id: 1, result: answers[method]!(params) });
  }) as typeof fetch;
  return { fetchImpl, asked };
};

describe("unreported payments to the Solana treasury", () => {
  it("lists the treasury's and its USDC account's succeeded signatures since the window opened, each once", async () => {
    const { fetchImpl, asked } = answering({
      getTokenAccountsByOwner: () => ({ value: [{ pubkey: "UsdcAccount" }] }),
      getSignaturesForAddress: ([address]) =>
        address === RAIL.treasury
          ? [
              { signature: "a", err: null, blockTime: 2_000 },
              { signature: "old", err: null, blockTime: 999 },
              { signature: "failed", err: { InstructionError: [0, "x"] }, blockTime: 2_000 },
            ]
          : [
              { signature: "b", err: null, blockTime: 1_500 },
              { signature: "a", err: null, blockTime: 2_000 },
            ],
    });
    const paid = await readSolanaTreasuryPayments({
      rpcUrl: "https://sol.test",
      usdc: RAIL.usdc,
      treasury: RAIL.treasury,
      since: 1_000,
      fetchImpl,
    });
    expect(paid).toEqual(["a", "b"]);
    expect(asked.filter(({ method }) => method === "getSignaturesForAddress").map(({ params }) => params[0])).toEqual([
      RAIL.treasury,
      "UsdcAccount",
    ]);
  });

  it("names the quote its memo carries, from one read of the transaction", async () => {
    const { fetchImpl, asked } = answering({ getTransaction: () => buildSolanaTx() });
    const names = await readSolanaQuoteNamer({ rpcUrl: "https://sol.test", signature: SIGNATURE, fetchImpl });
    expect(names({ token: RAIL.usdc, treasury: RAIL.treasury, quoteId: QUOTE_ID })).toBe(true);
    expect(names({ token: RAIL.usdc, treasury: RAIL.treasury, quoteId: "another" })).toBe(false);
    expect(asked).toHaveLength(1);
  });
});

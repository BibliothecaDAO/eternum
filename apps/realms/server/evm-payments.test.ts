import { describe, expect, it, vi } from "vitest";
import { evmPaymentRail, type EvmPaymentRail } from "@realms-world/chain";

import {
  decodeEvmTokenTransfers,
  EVM_MIN_CONFIRMATIONS,
  evmQuoteCalldataSuffix,
  hasMatchingEvmQuoteSuffix,
  isEvmTransactionClaimable,
  normalizeEvmTxHash,
  readEvmQuoteNamer,
  readEvmTransfer,
  readEvmTreasuryPayments,
} from "./evm-payments";

const PROD_RAIL = evmPaymentRail("production")!;
const STAGING_RAIL: EvmPaymentRail = {
  chainId: 11155111,
  treasury: "0x4444444444444444444444444444444444444444",
  tokens: [{ key: "lords", symbol: "LORDS", decimals: 18, address: "0x5555555555555555555555555555555555555555" }],
};
const lordsOf = (rail: EvmPaymentRail) => rail.tokens.find((token) => token.key === "lords")!.address;
const PROD_LORDS = lordsOf(PROD_RAIL);
const OTHER_TOKEN = "0x6666666666666666666666666666666666666666";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const PAYER = "0x1111111111111111111111111111111111111111";
const TX_HASH = `0x${"ab".repeat(32)}`;
const QUOTE_ID = "11111111-2222-4333-8444-555555555555";
const OTHER_QUOTE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

const topicAddress = (address: string) => `0x${address.slice(2).toLowerCase().padStart(64, "0")}`;
const hexAmount = (units: bigint) => `0x${units.toString(16).padStart(64, "0")}`;
const transferCalldata = (recipient: string, units: bigint, quoteId?: string) =>
  `0xa9059cbb${recipient.slice(2).toLowerCase().padStart(64, "0")}${units.toString(16).padStart(64, "0")}${
    quoteId ? evmQuoteCalldataSuffix(quoteId) : ""
  }`;

describe("Ethereum LORDS verification", () => {
  it("normalizes 32-byte hex transaction hashes and rejects invalid ones", () => {
    expect(normalizeEvmTxHash(`0x${"AB".repeat(32)}`)).toBe(TX_HASH);
    expect(normalizeEvmTxHash("0x1234")).toBeNull();
    expect(normalizeEvmTxHash("not-a-hash")).toBeNull();
  });

  it("decodes LORDS Transfer logs to the configured treasury only", () => {
    const logs = [
      {
        address: PROD_LORDS,
        topics: [TRANSFER_TOPIC, topicAddress(PAYER), topicAddress(PROD_RAIL.treasury)],
        data: hexAmount(10_000_000n),
      },
      {
        address: "0x0000000000000000000000000000000000000001",
        topics: [TRANSFER_TOPIC, topicAddress(PAYER), topicAddress(PROD_RAIL.treasury)],
        data: hexAmount(99_000_000n),
      },
      {
        address: PROD_LORDS,
        topics: [TRANSFER_TOPIC, topicAddress(PAYER), topicAddress("0x2222222222222222222222222222222222222222")],
        data: hexAmount(50_000_000n),
      },
    ];
    expect(decodeEvmTokenTransfers(logs, { token: PROD_LORDS, treasury: PROD_RAIL.treasury })).toEqual({
      payer: PAYER,
      paidUnits: 10_000_000n,
    });
  });

  it("counts only the quoted token's transfers when a receipt moves LORDS and another token to the treasury", () => {
    const toTreasury = (address: string, units: bigint) => ({
      address,
      topics: [TRANSFER_TOPIC, topicAddress(PAYER), topicAddress(PROD_RAIL.treasury)],
      data: hexAmount(units),
    });
    const logs = [toTreasury(PROD_LORDS, 250n * 10n ** 18n), toTreasury(OTHER_TOKEN, 10_000_000n)];
    expect(decodeEvmTokenTransfers(logs, { token: PROD_LORDS, treasury: PROD_RAIL.treasury })).toEqual({
      payer: PAYER,
      paidUnits: 250n * 10n ** 18n,
    });
    expect(decodeEvmTokenTransfers(logs, { token: OTHER_TOKEN, treasury: PROD_RAIL.treasury })).toEqual({
      payer: PAYER,
      paidUnits: 10_000_000n,
    });
  });

  it("strictly refuses unsupported chains and cross-environment mainnet/testnet mismatches", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    for (const chainId of [8453, 42161, 10, STAGING_RAIL.chainId]) {
      await expect(
        readEvmTransfer({
          rpcUrl: "https://eth.example",
          chainId,
          expectedChainId: PROD_RAIL.chainId,
          token: PROD_LORDS,
          treasury: PROD_RAIL.treasury,
          quoteId: QUOTE_ID,
          quotedUnits: 5_000_000n,
          txHash: TX_HASH,
          fetchImpl: fetchMock,
        }),
      ).rejects.toThrow(`Unsupported EVM payment chainId ${chainId}`);
    }
    for (const chainId of [8453, 42161, 10, PROD_RAIL.chainId]) {
      await expect(
        readEvmTransfer({
          rpcUrl: "https://sepolia.example",
          chainId,
          expectedChainId: STAGING_RAIL.chainId,
          token: lordsOf(STAGING_RAIL),
          treasury: STAGING_RAIL.treasury,
          quoteId: QUOTE_ID,
          quotedUnits: 5_000_000n,
          txHash: TX_HASH,
          fetchImpl: fetchMock,
        }),
      ).rejects.toThrow(`Unsupported EVM payment chainId ${chainId}`);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses an RPC that reports a mismatched chainId, redirects, or non-2xx HTTP responses", async () => {
    const baseRpc: typeof fetch = async () => Response.json({ jsonrpc: "2.0", id: 1, result: "0x2105" });
    await expect(
      readEvmTransfer({
        rpcUrl: "https://eth.example",
        chainId: PROD_RAIL.chainId,
        expectedChainId: PROD_RAIL.chainId,
        token: PROD_LORDS,
        treasury: PROD_RAIL.treasury,
        quoteId: QUOTE_ID,
        quotedUnits: 5_000_000n,
        txHash: TX_HASH,
        fetchImpl: baseRpc,
      }),
    ).rejects.toThrow("evm_rpc_chain_mismatch");

    const mainnetRpcOnStaging: typeof fetch = async () => Response.json({ jsonrpc: "2.0", id: 1, result: "0x1" });
    await expect(
      readEvmTransfer({
        rpcUrl: "https://sepolia.example",
        chainId: STAGING_RAIL.chainId,
        expectedChainId: STAGING_RAIL.chainId,
        token: lordsOf(STAGING_RAIL),
        treasury: STAGING_RAIL.treasury,
        quoteId: QUOTE_ID,
        quotedUnits: 5_000_000n,
        txHash: TX_HASH,
        fetchImpl: mainnetRpcOnStaging,
      }),
    ).rejects.toThrow(`evm_rpc_chain_mismatch: expected ${STAGING_RAIL.chainId}`);

    const redirectRpc: typeof fetch = async (_input, init) => {
      expect(init?.redirect).toBe("manual");
      return new Response(null, { status: 302, headers: { location: "https://evil.example" } });
    };
    await expect(
      readEvmTransfer({
        rpcUrl: "https://eth.example",
        chainId: PROD_RAIL.chainId,
        expectedChainId: PROD_RAIL.chainId,
        token: PROD_LORDS,
        treasury: PROD_RAIL.treasury,
        quoteId: QUOTE_ID,
        quotedUnits: 5_000_000n,
        txHash: TX_HASH,
        fetchImpl: redirectRpc,
      }),
    ).rejects.toThrow("evm_rpc_redirect_refused");

    const failingRpc: typeof fetch = async () => new Response("error", { status: 502 });
    await expect(
      readEvmTransfer({
        rpcUrl: "https://eth.example",
        chainId: PROD_RAIL.chainId,
        expectedChainId: PROD_RAIL.chainId,
        token: PROD_LORDS,
        treasury: PROD_RAIL.treasury,
        quoteId: QUOTE_ID,
        quotedUnits: 5_000_000n,
        txHash: TX_HASH,
        fetchImpl: failingRpc,
      }),
    ).rejects.toThrow("evm_rpc_http_502");
  });

  it("binds every Ethereum LORDS transfer to the quote calldata suffix and verifies confirmed transfers on production mainnet (1) and staging Sepolia (11155111), crediting a transfer at its second confirmation", async () => {
    expect(hasMatchingEvmQuoteSuffix(transferCalldata(PROD_RAIL.treasury, 5_000_000n, QUOTE_ID), QUOTE_ID)).toBe(true);
    expect(
      hasMatchingEvmQuoteSuffix(
        `0x6a761202${"00".repeat(32)}${transferCalldata(PROD_RAIL.treasury, 5_000_000n, QUOTE_ID).slice(2)}${"ff".repeat(65)}`,
        QUOTE_ID,
      ),
    ).toBe(true);
    expect(hasMatchingEvmQuoteSuffix(transferCalldata(PROD_RAIL.treasury, 5_000_000n), QUOTE_ID)).toBe(false);
    expect(hasMatchingEvmQuoteSuffix(transferCalldata(PROD_RAIL.treasury, 5_000_000n, OTHER_QUOTE_ID), QUOTE_ID)).toBe(
      false,
    );

    const makeRpc =
      (
        rail: typeof PROD_RAIL,
        latestBlock: number,
        status = "0x1",
        txInput = transferCalldata(rail.treasury, 5_000_000n, QUOTE_ID),
      ): typeof fetch =>
      async (_input, init) => {
        expect(init?.redirect).toBe("manual");
        const { method } = JSON.parse(String(init?.body)) as { method: string };
        if (method === "eth_chainId") {
          return Response.json({ jsonrpc: "2.0", id: 1, result: `0x${rail.chainId.toString(16)}` });
        }
        if (method === "eth_getTransactionReceipt") {
          return Response.json({
            jsonrpc: "2.0",
            id: 1,
            result: {
              status,
              blockNumber: "0x64",
              logs: [
                {
                  address: lordsOf(rail),
                  topics: [TRANSFER_TOPIC, topicAddress(PAYER), topicAddress(rail.treasury)],
                  data: hexAmount(5_000_000n),
                },
              ],
            },
          });
        }
        if (method === "eth_blockNumber") {
          return Response.json({ jsonrpc: "2.0", id: 1, result: `0x${latestBlock.toString(16)}` });
        }
        if (method === "eth_getTransactionByHash") {
          return Response.json({ jsonrpc: "2.0", id: 1, result: { input: txInput } });
        }
        if (method === "eth_getBlockByNumber") {
          return Response.json({ jsonrpc: "2.0", id: 1, result: { timestamp: "0x3e8" } });
        }
        throw new Error(`unexpected ${method}`);
      };

    expect(
      await readEvmTransfer({
        rpcUrl: "https://eth.example",
        chainId: PROD_RAIL.chainId,
        expectedChainId: PROD_RAIL.chainId,
        token: PROD_LORDS,
        treasury: PROD_RAIL.treasury,
        quoteId: QUOTE_ID,
        quotedUnits: 5_000_000n,
        txHash: TX_HASH,
        fetchImpl: async (_input, init) => {
          const { method } = JSON.parse(String(init?.body)) as { method: string };
          if (method === "eth_chainId") return Response.json({ jsonrpc: "2.0", id: 1, result: "0x1" });
          return Response.json({ jsonrpc: "2.0", id: 1, result: null });
        },
      }),
    ).toEqual({ status: "pending" });

    expect(
      await readEvmTransfer({
        rpcUrl: "https://eth.example",
        chainId: PROD_RAIL.chainId,
        expectedChainId: PROD_RAIL.chainId,
        token: PROD_LORDS,
        treasury: PROD_RAIL.treasury,
        quoteId: QUOTE_ID,
        quotedUnits: 5_000_000n,
        txHash: TX_HASH,
        fetchImpl: makeRpc(PROD_RAIL, 100 + EVM_MIN_CONFIRMATIONS - 2),
      }),
    ).toEqual({ status: "confirming", quoteMatched: true, confirmations: EVM_MIN_CONFIRMATIONS - 1 });

    expect(
      await readEvmTransfer({
        rpcUrl: "https://eth.example",
        chainId: PROD_RAIL.chainId,
        expectedChainId: PROD_RAIL.chainId,
        token: PROD_LORDS,
        treasury: PROD_RAIL.treasury,
        quoteId: QUOTE_ID,
        quotedUnits: 5_000_000n,
        txHash: TX_HASH,
        fetchImpl: makeRpc(PROD_RAIL, 100 + EVM_MIN_CONFIRMATIONS, "0x0"),
      }),
    ).toEqual({ status: "reverted" });

    expect(
      await readEvmTransfer({
        rpcUrl: "https://eth.example",
        chainId: PROD_RAIL.chainId,
        expectedChainId: PROD_RAIL.chainId,
        token: PROD_LORDS,
        treasury: PROD_RAIL.treasury,
        quoteId: QUOTE_ID,
        quotedUnits: 5_000_000n,
        txHash: TX_HASH,
        fetchImpl: makeRpc(
          PROD_RAIL,
          100 + EVM_MIN_CONFIRMATIONS,
          "0x1",
          transferCalldata(PROD_RAIL.treasury, 5_000_000n),
        ),
      }),
    ).toEqual({ status: "unquoted", payer: PAYER, paidUnits: 5_000_000n, timestamp: 1_000 });

    expect(
      await readEvmTransfer({
        rpcUrl: "https://eth.example",
        chainId: PROD_RAIL.chainId,
        expectedChainId: PROD_RAIL.chainId,
        token: PROD_LORDS,
        treasury: PROD_RAIL.treasury,
        quoteId: QUOTE_ID,
        quotedUnits: 5_000_000n,
        txHash: TX_HASH,
        fetchImpl: async (_input, init) => {
          const { method } = JSON.parse(String(init?.body)) as { method: string };
          if (method === "eth_chainId") return Response.json({ jsonrpc: "2.0", id: 1, result: "0x1" });
          if (method === "eth_getTransactionReceipt") {
            return Response.json({ jsonrpc: "2.0", id: 1, result: { status: "0x1", blockNumber: "0x64", logs: [] } });
          }
          if (method === "eth_blockNumber") {
            return Response.json({
              jsonrpc: "2.0",
              id: 1,
              result: `0x${(100 + EVM_MIN_CONFIRMATIONS).toString(16)}`,
            });
          }
          if (method === "eth_getTransactionByHash") return Response.json({ jsonrpc: "2.0", id: 1, result: null });
          throw new Error(`unexpected ${method}`);
        },
      }),
    ).toEqual({ status: "unrelated" });

    expect(
      await readEvmTransfer({
        rpcUrl: "https://eth.example",
        chainId: PROD_RAIL.chainId,
        expectedChainId: PROD_RAIL.chainId,
        token: PROD_LORDS,
        treasury: PROD_RAIL.treasury,
        quoteId: QUOTE_ID,
        quotedUnits: 5_000_000n,
        txHash: TX_HASH,
        fetchImpl: makeRpc(
          PROD_RAIL,
          100 + EVM_MIN_CONFIRMATIONS,
          "0x1",
          transferCalldata(PROD_RAIL.treasury, 5_000_000n, OTHER_QUOTE_ID),
        ),
      }),
    ).toEqual({ status: "unquoted", payer: PAYER, paidUnits: 5_000_000n, timestamp: 1_000 });

    for (const rail of [PROD_RAIL, STAGING_RAIL]) {
      expect(
        await readEvmTransfer({
          rpcUrl: "https://eth.example",
          chainId: rail.chainId,
          expectedChainId: rail.chainId,
          token: lordsOf(rail),
          treasury: rail.treasury,
          quoteId: QUOTE_ID,
          quotedUnits: 5_000_000n,
          txHash: TX_HASH,
          fetchImpl: makeRpc(rail, 100 + EVM_MIN_CONFIRMATIONS - 1),
        }),
      ).toEqual({ status: "confirmed", payer: PAYER, paidUnits: 5_000_000n, timestamp: 1_000 });
    }

    const transferMinedIn100 = (latestBlock: number) =>
      readEvmTransfer({
        rpcUrl: "https://eth.example",
        chainId: PROD_RAIL.chainId,
        expectedChainId: PROD_RAIL.chainId,
        token: PROD_LORDS,
        treasury: PROD_RAIL.treasury,
        quoteId: QUOTE_ID,
        quotedUnits: 5_000_000n,
        txHash: TX_HASH,
        fetchImpl: makeRpc(PROD_RAIL, latestBlock),
      });
    expect(await transferMinedIn100(100)).toEqual({ status: "confirming", quoteMatched: true, confirmations: 1 });
    expect(await transferMinedIn100(101)).toEqual({
      status: "confirmed",
      payer: PAYER,
      paidUnits: 5_000_000n,
      timestamp: 1_000,
    });
  });

  it("lets a quote claim a transaction only once the chain shows it bound to the quote, or mined", async () => {
    const claimable = (tx: Record<string, unknown> | null) =>
      isEvmTransactionClaimable({
        rpcUrl: "https://eth.example",
        quoteId: QUOTE_ID,
        txHash: TX_HASH,
        fetchImpl: async () => Response.json({ jsonrpc: "2.0", id: 1, result: tx }),
      });
    const sent = { to: PROD_LORDS, blockNumber: null };
    expect(await claimable(null)).toBe(false);
    expect(await claimable({ ...sent, input: transferCalldata(PROD_RAIL.treasury, 5_000_000n, QUOTE_ID) })).toBe(true);
    expect(await claimable({ ...sent, input: transferCalldata(PROD_RAIL.treasury, 5_000_000n, OTHER_QUOTE_ID) })).toBe(
      false,
    );
    expect(
      await claimable({ ...sent, input: transferCalldata(PROD_RAIL.treasury, 5_000_000n), blockNumber: "0x64" }),
    ).toBe(true);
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

describe("unreported payments to the EVM treasury", () => {
  it("reads the treasury's LORDS transfers in finalized blocks only, in ranges a 10-block provider answers, from where its last read ended", async () => {
    const HEAD = 0x1000;
    const landed = [
      { block: HEAD - 290, address: PROD_LORDS, transactionHash: "0xa" },
      { block: HEAD - 250, address: PROD_LORDS, transactionHash: "0xb" },
      { block: HEAD - 200, address: PROD_LORDS, transactionHash: "0xc" },
      { block: HEAD - 195, address: PROD_LORDS, transactionHash: "0xd" },
    ];
    const asked: { from: number; to: number }[] = [];
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
      if (method === "eth_getBlockByNumber") {
        expect(params).toEqual(["finalized", false]);
        return Response.json({ jsonrpc: "2.0", id: 1, result: { number: `0x${HEAD.toString(16)}` } });
      }
      const filter = params[0] as { fromBlock: string; toBlock: string; address: string | string[] };
      const [from, to] = [Number(filter.fromBlock), Number(filter.toBlock)];
      if (to - from + 1 > 10) return new Response("block range too large", { status: 400 });
      asked.push({ from, to });
      const logs = landed.filter(
        (log) => [filter.address].flat().includes(log.address) && log.block >= from && log.block <= to,
      );
      return Response.json({ jsonrpc: "2.0", id: 1, result: logs });
    }) as typeof fetch;
    const read = (after: number | null) =>
      readEvmTreasuryPayments({
        rpcUrl: "https://eth.test",
        tokens: PROD_RAIL.tokens,
        treasury: PROD_RAIL.treasury,
        seconds: 3_600,
        after,
        fetchImpl,
      });

    expect(await read(null)).toEqual({ payments: ["0xa", "0xb"], through: HEAD - 241 });
    expect(asked[0]).toEqual({ from: HEAD - 300, to: HEAD - 291 });
    expect(await read(HEAD - 241)).toEqual({ payments: ["0xc", "0xd"], through: HEAD - 181 });
    expect(await read(HEAD - 5)).toEqual({ payments: [], through: HEAD });
    expect(await read(HEAD)).toEqual({ payments: [], through: HEAD });
    expect(await read(HEAD - 10_000)).toEqual({ payments: ["0xa", "0xb"], through: HEAD - 241 });
  });

  it("names a quote by its calldata memo, from one read of the transaction", async () => {
    const tx = answering({
      eth_getTransactionByHash: () => ({ to: PROD_LORDS, input: transferCalldata(PROD_RAIL.treasury, 10n, QUOTE_ID) }),
    });
    const names = await readEvmQuoteNamer({ rpcUrl: "https://eth.test", txHash: TX_HASH, fetchImpl: tx.fetchImpl });
    expect(names(QUOTE_ID)).toBe(true);
    expect(names(OTHER_QUOTE_ID)).toBe(false);
    expect(tx.asked).toHaveLength(1);
  });
});

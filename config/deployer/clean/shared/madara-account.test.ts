import { expect, test } from "bun:test";
import { RpcProvider } from "starknet";
import { createMadaraAccount } from "./madara-account";

const bound = (amount: bigint, price: bigint) => ({ max_amount: amount, max_price_per_unit: price });
const CALL = { contractAddress: "0x1", entrypoint: "play", calldata: [] };

async function withNode(run: (provider: RpcProvider, sent: Record<string, unknown>[]) => Promise<void>) {
  const sent: Record<string, unknown>[] = [];
  const fee = { l1_gas_consumed: "0x0", l1_gas_price: "0x5", l1_data_gas_consumed: "0x80", l1_data_gas_price: "0x7" };
  const answers: Record<string, unknown> = {
    starknet_specVersion: "0.10.2",
    starknet_chainId: "0x1",
    starknet_getNonce: "0x0",
    starknet_getClassHashAt: "0x2",
    starknet_getClassAt: { sierra_program: [], contract_class_version: "0.1.0", entry_points_by_type: {}, abi: "[]" },
    starknet_estimateFee: [{ ...fee, l2_gas_consumed: "0x3e8", l2_gas_price: "0x9", overall_fee: "0x10", unit: "FRI" }],
    starknet_addInvokeTransaction: { transaction_hash: "0xabc" },
  };
  const node = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { id, method, params } = (await request.json()) as { id: number; method: string; params: never };
      if (method === "starknet_addInvokeTransaction")
        sent.push((params as { invoke_transaction: Record<string, unknown> }).invoke_transaction);
      return Response.json({ jsonrpc: "2.0", id, result: answers[method] });
    },
  });
  try {
    await run(new RpcProvider({ nodeUrl: `http://127.0.0.1:${node.port}` }), sent);
  } finally {
    await node.stop(true);
  }
}

test("a deploy transaction carries the node's gas amounts at a price of zero", async () => {
  await withNode(async (provider, sent) => {
    await createMadaraAccount(provider, "0x10", "0x1").execute(CALL, { tip: 0 });
    const bounds = sent[0]!.resource_bounds as Record<string, { max_amount: string; max_price_per_unit: string }>;
    expect(Object.values(bounds).map(({ max_price_per_unit }) => max_price_per_unit)).toEqual(["0x0", "0x0", "0x0"]);
    expect(BigInt(bounds.l2_gas!.max_amount)).toBeGreaterThanOrEqual(1_000n);
  });
});

test("a deploy transaction that names a gas price is refused before it is signed", async () => {
  await withNode(async (provider, sent) => {
    const resourceBounds = { l1_gas: bound(0n, 0n), l1_data_gas: bound(0n, 0n), l2_gas: bound(1_000n, 1n) };
    const account = createMadaraAccount(provider, "0x10", "0x1");
    await expect(account.execute(CALL, { tip: 0, resourceBounds })).rejects.toThrow("gas price on the game chain");
    expect(sent).toEqual([]);
  });
});

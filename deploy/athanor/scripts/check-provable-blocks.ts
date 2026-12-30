import { type RpcProvider } from "starknet";
import { nodeProvider } from "../../../config/deployer/clean/shared/node-provider";
import { provableTransaction } from "../vrf/transaction";

const PROVEN_PROTOCOL = "0.14.2";
const READS_AT_ONCE = 16;

export interface ProducedBlock {
  block_number: number;
  starknet_version: string;
  transactions: readonly { transaction_hash?: string }[];
}

export function unprovableParts(block: ProducedBlock): string[] {
  const protocol = block.starknet_version === PROVEN_PROTOCOL ? [] : [`protocol ${block.starknet_version}`];
  const transactions = block.transactions.filter((transaction) => !provableTransaction(transaction));
  return [...protocol, ...transactions.map((transaction) => `transaction ${transaction.transaction_hash}`)].map(
    (part) => `block ${block.block_number}: ${part}`,
  );
}

async function unprovableBlocks(provider: RpcProvider, first: number, last: number): Promise<string[]> {
  const found: string[] = [];
  for (let start = first; start <= last; start += READS_AT_ONCE) {
    const count = Math.min(READS_AT_ONCE, last - start + 1);
    const blocks = await Promise.all(Array.from({ length: count }, (_, n) => provider.getBlockWithTxs(start + n)));
    found.push(...blocks.flatMap((block) => unprovableParts(block as ProducedBlock)));
  }
  return found;
}

async function main(): Promise<void> {
  const [rpcUrl, from] = process.argv.slice(2);
  if (!rpcUrl || !/^\d+$/.test(from ?? "")) throw new Error("Usage: bun check-provable-blocks.ts RPC_URL FIRST_BLOCK");
  const provider = nodeProvider(rpcUrl);
  const last = await provider.getBlockNumber();
  const found = await unprovableBlocks(provider, Number(from), last);
  if (found.length) throw new Error(`Proofs can only start after these blocks:\n${found.join("\n")}`);
  console.log(JSON.stringify({ event: "blocks_provable", first: Number(from), last }));
}

if (import.meta.main) await main();

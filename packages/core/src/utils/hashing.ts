import { hash, type BigNumberish } from "starknet";

const KEPT_HASH_LIMIT = 100_000;
const keptHashes = new Map<string, string>();

export const poseidonOf = (elements: readonly BigNumberish[]): string => {
  const input = elements.join(",");
  const kept = keptHashes.get(input);
  if (kept !== undefined) return kept;
  if (keptHashes.size >= KEPT_HASH_LIMIT) keptHashes.clear();
  const computed = hash.computePoseidonHashOnElements([...elements]);
  keptHashes.set(input, computed);
  return computed;
};

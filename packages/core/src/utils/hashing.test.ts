import { hash } from "starknet";
import { describe, expect, it, vi } from "vitest";

import { poseidonOf } from "./hashing";

vi.mock("starknet", async (original) => {
  const starknet = await original<typeof import("starknet")>();
  return {
    ...starknet,
    hash: { ...starknet.hash, computePoseidonHashOnElements: vi.fn(starknet.hash.computePoseidonHashOnElements) },
  };
});

const hashes = vi.mocked(hash.computePoseidonHashOnElements);
const hashesDuring = (read: () => void): number => {
  const before = hashes.mock.calls.length;
  read();
  return hashes.mock.calls.length - before;
};

describe("Poseidon hashing", () => {
  it("hashes the complete ordered input as the contract does", () => {
    const elements = [987654321n, 123456789n];
    const expected = hash.computePoseidonHashOnElements(elements);
    expect(poseidonOf(elements)).toBe(expected);
    expect(poseidonOf([...elements].reverse())).not.toBe(expected);
    expect(poseidonOf([elements[0]!])).not.toBe(expected);
  });

  it("hashes each input once, however often it is read", () => {
    const inputs = [
      [6n, 0x5a11n],
      [6n, 0x5a12n],
      [6n, 0x5a13n],
    ];
    expect(hashesDuring(() => Array.from({ length: 1_000 }, (_, read) => poseidonOf(inputs[read % 3]!)))).toBe(3);
  });

  it("keeps at most 100,000 hashes, so inputs from outside cannot grow it without end", () => {
    const contractHash = hashes.getMockImplementation()!;
    hashes.mockImplementation((elements) => `0x${elements.length}`);
    const first = 0x7000_0000n;
    for (let element = first; element < first + 100_001n; element += 1n) poseidonOf([element]);
    expect(hashesDuring(() => poseidonOf([first + 1n]))).toBe(1);
    expect(hashesDuring(() => poseidonOf([first + 100_000n]))).toBe(0);
    hashes.mockImplementation(contractHash);
  });
});

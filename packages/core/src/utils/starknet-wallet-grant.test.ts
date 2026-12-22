import { readFileSync } from "node:fs";
import { hash } from "starknet";
import { expect, it, vi } from "vitest";

import { nativeIdentifiers } from "../../../../contracts/l3/world-native/schema/client.gen";
import { starknetWalletCredit } from "./starknet-wallet-grant";

const { STARKNET_REALM_SKIN } = nativeIdentifiers.realmSkin;

vi.mock("starknet", async (original) => {
  const starknet = await original<typeof import("starknet")>();
  return {
    ...starknet,
    hash: { ...starknet.hash, computePoseidonHashOnElements: vi.fn(starknet.hash.computePoseidonHashOnElements) },
  };
});

it("credits the contract's Starknet skin under the id the contract reads, for every shared vector", () => {
  const fields = readFileSync(
    new URL("../../../../contracts/l3/world-native/tests/fixtures/starknet-wallet-credits.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(BigInt);
  expect(fields).toHaveLength(9);
  expect(fields.shift()).toBe(BigInt(STARKNET_REALM_SKIN));
  while (fields.length) {
    const [account, id] = fields.splice(0, 2) as [bigint, bigint];
    expect(starknetWalletCredit(account).id, String(account)).toBe(id);
  }
});

it("hashes each account's credit id once, however many realms read it", () => {
  const hashes = vi.mocked(hash.computePoseidonHashOnElements);
  const owners = [0x5a11n, 0x5a12n, 0x5a13n];
  const before = hashes.mock.calls.length;
  const ids = Array.from({ length: 1_000 }, (_, read) => starknetWalletCredit(owners[read % owners.length]!).id);
  expect(hashes.mock.calls.length - before).toBe(owners.length);
  expect(ids.slice(0, owners.length)).toEqual(
    owners.map((owner) => BigInt(hash.computePoseidonHashOnElements([STARKNET_REALM_SKIN, owner]))),
  );
  expect(new Set(ids).size).toBe(owners.length);
});

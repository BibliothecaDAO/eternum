import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { STARKNET_REALM_SKIN, starknetWalletCredit } from "./starknet-wallet-grant";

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

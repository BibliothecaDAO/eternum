import type { ProviderInterface } from "starknet";
import { expect, it } from "vitest";

import { ledgerReader, lordsCentsTextOf, lordsOf, tokenTextOf, tokenUnitsOf, transferCall } from "./ledger";

const WEI = 10n ** 18n;

it("counts held LORDS in whole units, rounded down", () => {
  expect(lordsOf(1_234n * WEI + 999n)).toBe(1234);
});

it("reads the LORDS token from the ledger itself, and balances on the token it names", async () => {
  const calls: { contractAddress: string; entrypoint: string; calldata?: unknown }[] = [];
  const provider = {
    callContract: async (call: { contractAddress: string; entrypoint: string; calldata?: unknown }) => {
      calls.push(call);
      if (call.entrypoint === "lords") return ["0x10e5"];
      return ["7", "1"];
    },
  } as unknown as ProviderInterface;
  const read = ledgerReader(provider, "0xledger");
  await expect(read.lordsToken()).resolves.toBe("0x10e5");
  await expect(read.balanceOf("0x57e1", "0x4a1")).resolves.toBe(7n + (1n << 128n));
  expect(calls.map(({ contractAddress, entrypoint }) => [contractAddress, entrypoint])).toEqual([
    ["0xledger", "lords"],
    ["0x57e1", "balance_of"],
  ]);
});

it("reads an 18-decimal token as a player types it, and writes it back the same way", () => {
  expect(tokenUnitsOf("12", 18)).toBe(12n * WEI);
  expect(tokenUnitsOf(" 0.5 ", 18)).toBe(WEI / 2n);
  expect(tokenUnitsOf("1.000000000000000001", 18)).toBe(WEI + 1n);
  for (const typed of ["", "1.", ".5", "-1", "1e3", "1.0000000000000000001", "abc"])
    expect(tokenUnitsOf(typed, 18)).toBeNull();
  expect(tokenTextOf(12n * WEI, 18)).toBe("12");
  expect(tokenTextOf(WEI / 2n, 18)).toBe("0.5");
  expect(tokenTextOf(WEI + 1n, 18)).toBe("1.000000000000000001");
  expect(tokenUnitsOf(tokenTextOf(1_234_567_891_234_567_891n, 18), 18)).toBe(1_234_567_891_234_567_891n);
});

it("reads a 6-decimal token as a player types it, refusing a seventh decimal, and writes it back", () => {
  expect(tokenUnitsOf("25", 6)).toBe(25_000_000n);
  expect(tokenUnitsOf("0.000001", 6)).toBe(1n);
  expect(tokenUnitsOf("12.5", 6)).toBe(12_500_000n);
  expect(tokenUnitsOf("0.0000001", 6)).toBeNull();
  expect(tokenTextOf(25_000_000n, 6)).toBe("25");
  expect(tokenTextOf(12_500_001n, 6)).toBe("12.500001");
  expect(tokenUnitsOf(tokenTextOf(987_654_321n, 6), 6)).toBe(987_654_321n);
});

it("writes a fee to two decimals rounded up, never under what it may take, and a balance rounded down", () => {
  const fee = 7_880_650_978_512_778_123n;
  expect(lordsCentsTextOf(fee, "up")).toBe("7.89");
  expect(lordsCentsTextOf(fee, "down")).toBe("7.88");
  expect(lordsCentsTextOf(9n * WEI, "up")).toBe("9.00");
  expect(lordsCentsTextOf(1n, "up")).toBe("0.01");
  expect(lordsCentsTextOf(1n, "down")).toBe("0.00");
  expect(lordsCentsTextOf(1_234n * WEI + WEI / 20n, "down")).toBe("1234.05");
});

it("sends LORDS with the token's transfer, its amount as a u256", () => {
  expect(transferCall("0x124", "0x5", (1n << 128n) + 7n)).toEqual({
    contractAddress: "0x124",
    entrypoint: "transfer",
    calldata: ["0x5", "7", "1"],
  });
});

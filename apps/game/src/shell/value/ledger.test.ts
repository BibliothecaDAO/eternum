import type { ProviderInterface } from "starknet";
import { expect, it } from "vitest";

import {
  ledgerReader,
  lordsCentsTextOf,
  lordsShortTextOf,
  lordsTextOf,
  tokenBalanceTextOf,
  tokenTextOf,
  tokenUnitsOf,
  transferCall,
} from "./ledger";

const WEI = 10n ** 18n;

it("writes held LORDS truncated, never rounded, and never a non-zero balance under one as 0", () => {
  expect(lordsTextOf((WEI * 9n) / 10n)).toBe("0.9");
  expect(lordsShortTextOf((WEI * 9n) / 10n)).toBe("0.9");
  expect(lordsShortTextOf((WEI * 7n) / 100n)).toBe("0.07");
  expect(lordsShortTextOf(1n)).toBe("<0.0001");
  expect(lordsTextOf(1_234n * WEI + (WEI * 999n) / 1000n)).toBe("1,234.99");
  expect(lordsShortTextOf(102_399n * WEI)).toBe("102.3K");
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

it("reads a wallet's token balances in full, truncated: two decimals from one, four below it, dust as such", () => {
  expect(tokenBalanceTextOf(102_290_000_477_414_471_717_790n, 18)).toBe("102,290");
  expect(tokenBalanceTextOf(69_591_485_170_615_733n, 18)).toBe("0.0695");
  expect(tokenBalanceTextOf(3_359_743_008_128_645_841_639n, 18)).toBe("3,359.74");
  expect(tokenBalanceTextOf(7_999_999_975_298_014_896_410n, 18)).toBe("7,999.99");
  expect(tokenBalanceTextOf(300_000_000n, 6)).toBe("300");
  expect(tokenBalanceTextOf(7_999_999_999_999_999_999_999n, 18)).toBe("7,999.99");
  expect(tokenBalanceTextOf(50_000_000_000_000n, 18)).toBe("<0.0001");
  expect(tokenBalanceTextOf(0n, 18)).toBe("0");
});

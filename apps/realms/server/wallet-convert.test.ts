import {
  convertCalls,
  EKUBO_BRIDGED_USDC,
  EKUBO_ROUTER,
  EKUBO_SURVIVOR_POOL_EXTENSION,
  MAINNET_TOKENS,
  type ConvertSell,
  type EkuboCall,
  type PoolKey,
} from "@realms-world/chain";
import { hash } from "starknet";
import { expect, it } from "vitest";

import { isWalletConvert, type WalletCall } from "./wallet-convert";

const { eth: ETH, strk: STRK, survivor: SURVIVOR, usdc: USDC, lords: LORDS } = MAINNET_TOKENS;
const WALLET_TOKENS = new Set(Object.values(MAINNET_TOKENS).map(({ address }) => BigInt(address)));
const pool = (token0: string, token1: string, extension = "0x0"): PoolKey => ({
  token0,
  token1,
  fee: 1n,
  tickSpacing: 200n,
  extension,
});
const sell = (token: string, amount: bigint, pools: PoolKey[], routes = 1): ConvertSell => ({
  token,
  amount,
  minimum: 1n,
  routes: Array.from({ length: routes }, () => ({ pools, amountIn: amount / BigInt(routes) })),
});
const asWallet = (calls: EkuboCall[]): WalletCall[] =>
  calls.map(({ contractAddress, entrypoint, calldata }) => ({
    to: contractAddress,
    selector: hash.getSelectorFromName(entrypoint),
    calldata,
  }));
const converts = (calls: EkuboCall[]) => isWalletConvert(asWallet(calls), WALLET_TOKENS);

const ethIntoUsdc = sell(ETH.address, 12n * 10n ** 15n, [pool(USDC.address, ETH.address)]);
const strkIntoUsdc = sell(
  STRK.address,
  100n * 10n ** 18n,
  [pool(STRK.address, ETH.address), pool(USDC.address, ETH.address)],
  2,
);

it("sponsors two tokens converted into USDC in one execution, each sold whole through Ekubo's router", () => {
  const calls = convertCalls([ethIntoUsdc, strkIntoUsdc], USDC.address);
  expect(calls).toHaveLength(8);
  expect(converts(calls)).toBe(true);
});

it("takes a route through bridged USDC and SURVIVOR's pool extension, and no other extension", () => {
  const throughBridged = sell(STRK.address, 10n, [
    pool(STRK.address, EKUBO_BRIDGED_USDC),
    pool(USDC.address, EKUBO_BRIDGED_USDC),
  ]);
  expect(converts(convertCalls([throughBridged], USDC.address))).toBe(true);
  const survivor = sell(SURVIVOR.address, 10n, [pool(USDC.address, SURVIVOR.address, EKUBO_SURVIVOR_POOL_EXTENSION)]);
  expect(converts(convertCalls([survivor], USDC.address))).toBe(true);
  const elsewhere = sell(SURVIVOR.address, 10n, [pool(USDC.address, SURVIVOR.address, "0x1234")]);
  expect(converts(convertCalls([elsewhere], USDC.address))).toBe(false);
});

it("refuses bridged USDC or any token the wallet does not hold as a sale, a target or a pool's token", () => {
  const bridgedSold = sell(EKUBO_BRIDGED_USDC, 10n, [pool(USDC.address, EKUBO_BRIDGED_USDC)]);
  expect(converts(convertCalls([bridgedSold], USDC.address))).toBe(false);
  expect(converts(convertCalls([ethIntoUsdc], EKUBO_BRIDGED_USDC))).toBe(false);
  const stranger = sell("0x5ca1ab1e", 10n, [pool(USDC.address, "0x5ca1ab1e")]);
  expect(converts(convertCalls([stranger], USDC.address))).toBe(false);
  const strangePool = sell(ETH.address, 10n, [pool(ETH.address, "0x5ca1ab1e"), pool(USDC.address, "0x5ca1ab1e")]);
  expect(converts(convertCalls([strangePool], USDC.address))).toBe(false);
  expect(converts(convertCalls([ethIntoUsdc], SURVIVOR.address))).toBe(false);
});

it("refuses a call to any other contract, an approve, a block out of order, and anything after the blocks", () => {
  const calls = convertCalls([ethIntoUsdc], USDC.address);
  const [transfer, swap, minimum, clear] = calls as [EkuboCall, EkuboCall, EkuboCall, EkuboCall];
  expect(converts([transfer, swap, { ...minimum, contractAddress: "0x5ca1ab1e" }, clear])).toBe(false);
  expect(converts([{ ...transfer, entrypoint: "approve" }, swap, minimum, clear])).toBe(false);
  expect(converts([transfer, minimum, swap, clear])).toBe(false);
  expect(converts([...calls, { contractAddress: EKUBO_ROUTER, entrypoint: "clear", calldata: [USDC.address] }])).toBe(
    false,
  );
});

it("refuses a swap that sells other than the amount sent, an exact-output route, a token sold twice or the target sold", () => {
  const [transfer, swap, minimum, clear] = convertCalls([ethIntoUsdc], USDC.address) as [
    EkuboCall,
    EkuboCall,
    EkuboCall,
    EkuboCall,
  ];
  expect(converts([{ ...transfer, calldata: [EKUBO_ROUTER, "0x1", "0x0"] }, swap, minimum, clear])).toBe(false);
  expect(converts([transfer, { ...swap, calldata: [...swap.calldata.slice(0, -1), "0x1"] }, minimum, clear])).toBe(
    false,
  );
  expect(converts(convertCalls([ethIntoUsdc, ethIntoUsdc], USDC.address))).toBe(false);
  expect(converts(convertCalls([sell(USDC.address, 10n, [pool(USDC.address, ETH.address)])], USDC.address))).toBe(
    false,
  );
  const fiveSells = convertCalls(
    [
      ethIntoUsdc,
      strkIntoUsdc,
      sell(LORDS.address, 10n, [pool(LORDS.address, USDC.address)]),
      ...Array(2).fill(ethIntoUsdc),
    ],
    USDC.address,
  );
  expect(converts(fiveSells)).toBe(false);
});

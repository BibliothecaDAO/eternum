import { expect, it } from "vitest";
import {
  EKUBO_BRIDGED_USDC,
  EKUBO_ROUTER,
  LORDS_ADDRESS,
  MAINNET_TOKENS,
  type LordsCall,
  type PoolKey,
} from "@realms-world/chain";

import { KEY_ACCOUNT_CLASS_HASH, keyAccountDeployment } from "@realms-world/identity/account";
import { ec, typedData } from "starknet";

import { sponsoredKeyAccountSender, type BuiltExecution, type GasPayer, type WalletDeployment } from "./paymaster";
import { convertShopPayments, type ShopConversionWorld } from "./shop-conversion";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { migrationStatements } from "./workerd-harness";

const USDC = MAINNET_TOKENS.usdc.address;
const TREASURY = "0x7a";
const BURNER = "0x045c587318c9ebcf2fbe21febf288ee2e3597a21cd48676005a5770a50d433c5";
const NOW = 2_000_000;
const DAY = 86_400;
const SAFE_POOL: PoolKey = { token0: USDC, token1: LORDS_ADDRESS, fee: 1n, tickSpacing: 1n, extension: "0x0" };
const UNKNOWN_POOL: PoolKey = { ...SAFE_POOL, token1: "0x999" };

const conversionShop = async (held: { usdc?: bigint; lords?: bigint }, lordsBought = 0n) => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  const balances = new Map<string, bigint>([
    [USDC, held.usdc ?? 0n],
    [LORDS_ADDRESS, held.lords ?? 0n],
  ]);
  const sent: LordsCall[][] = [];
  const quotes: { route: PoolKey[]; refused: boolean } = { route: [SAFE_POOL], refused: false };
  const world: ShopConversionWorld = {
    db,
    payee: { token: LORDS_ADDRESS, treasury: TREASURY, veLords: BURNER },
    readBalance: async (token) => balances.get(token)!,
    quoteLords: async (usdc) => {
      if (quotes.refused) throw new Error("Ekubo: no quote sells the amount");
      return { routes: [{ pools: quotes.route, amountIn: usdc }], amountOut: lordsBought };
    },
    send: async (calls) => {
      sent.push(calls);
      if (calls.some(({ entrypoint }) => entrypoint === "multi_multihop_swap")) {
        balances.set(USDC, 0n);
        balances.set(LORDS_ADDRESS, balances.get(LORDS_ADDRESS)! + lordsBought);
      } else balances.set(LORDS_ADDRESS, 0n);
      return `0x${sent.length}`;
    },
    now: () => NOW,
  };
  const journal = () =>
    db
      .prepare(
        `SELECT "ran_at" AS "ranAt", "usdc_sold" AS "usdcSold", "swap_transaction" AS "swap", "lords_split" AS "lords",
         "treasury_wei" AS "treasuryWei", "burner_wei" AS "burnerWei", "split_transaction" AS "split"
         FROM "shop_conversions" ORDER BY "id"`,
      )
      .all()
      .then(({ results }) => results);
  return { world, balances, sent, quotes, journal };
};

const splitOf = (lords: bigint, treasuryWei: bigint, burnerWei: bigint) => [
  { contractAddress: LORDS_ADDRESS, entrypoint: "transfer", calldata: [TREASURY, String(treasuryWei), "0"] },
  { contractAddress: LORDS_ADDRESS, entrypoint: "transfer", calldata: [BURNER, String(burnerWei), "0"] },
  { contractAddress: BURNER, entrypoint: "burn_lords", calldata: [] },
];

it("sells the receiving account's USDC for LORDS at no less than 99% of Ekubo's quote, then sends 95% to the treasury and 5% to the burner and burns it", async () => {
  const { world, sent, journal } = await conversionShop({ usdc: 3_000_000n }, 1_000n * 10n ** 18n);
  await convertShopPayments(world);

  expect(sent).toHaveLength(2);
  const [swap, split] = sent as [LordsCall[], LordsCall[]];
  expect(swap[0]).toEqual({
    contractAddress: USDC,
    entrypoint: "transfer",
    calldata: [EKUBO_ROUTER, "0x2dc6c0", "0x0"],
  });
  expect(swap.find(({ entrypoint }) => entrypoint === "clear_minimum")?.calldata).toEqual([
    LORDS_ADDRESS,
    `0x${(990n * 10n ** 18n).toString(16)}`,
    "0x0",
  ]);
  expect(split).toEqual(splitOf(1_000n * 10n ** 18n, 950n * 10n ** 18n, 50n * 10n ** 18n));
  expect(await journal()).toEqual([
    {
      ranAt: NOW,
      usdcSold: "3000000",
      swap: "0x1",
      lords: (1_000n * 10n ** 18n).toString(),
      treasuryWei: (950n * 10n ** 18n).toString(),
      burnerWei: (50n * 10n ** 18n).toString(),
      split: "0x2",
    },
  ]);
});

it("splits LORDS a crashed run left after its swap, together with what the next sale buys", async () => {
  const leftover = await conversionShop({ lords: 20n * 10n ** 18n });
  await convertShopPayments(leftover.world);
  expect(leftover.sent).toEqual([splitOf(20n * 10n ** 18n, 19n * 10n ** 18n, 10n ** 18n)]);

  const both = await conversionShop({ usdc: 1_000_000n, lords: 20n * 10n ** 18n }, 80n * 10n ** 18n);
  await convertShopPayments(both.world);
  expect(both.sent[1]).toEqual(splitOf(100n * 10n ** 18n, 95n * 10n ** 18n, 5n * 10n ** 18n));
});

it("sends nothing when the account holds nothing, and runs again only a day later unless $50 of USDC arrives", async () => {
  const { world, balances, sent, journal } = await conversionShop({});
  await convertShopPayments(world);
  expect(sent).toEqual([]);
  expect(await journal()).toMatchObject([{ usdcSold: "0", swap: null, lords: "0", split: null }]);

  balances.set(USDC, 49_999_999n);
  world.now = () => NOW + DAY - 1;
  await convertShopPayments(world);
  expect(sent).toEqual([]);

  balances.set(USDC, 50_000_000n);
  await convertShopPayments(world);
  expect(sent).toHaveLength(1);

  balances.set(USDC, 1n);
  await convertShopPayments(world);
  expect(sent).toHaveLength(1);
  world.now = () => NOW + 2 * DAY;
  await convertShopPayments(world);
  expect(sent).toHaveLength(2);
});

it("sends nothing and keeps no run when Ekubo gives no quote or routes through a pool outside the tokens the wallet converts, as Ekubo's USDC to LORDS route through ETH is not", async () => {
  const refused = await conversionShop({ usdc: 3_000_000n });
  refused.quotes.refused = true;
  await expect(convertShopPayments(refused.world)).rejects.toThrow("Ekubo");
  expect(refused.sent).toEqual([]);
  expect(await refused.journal()).toEqual([]);

  const unknown = await conversionShop({ usdc: 3_000_000n });
  unknown.quotes.route = [UNKNOWN_POOL];
  await expect(convertShopPayments(unknown.world)).rejects.toThrow("shop_conversion_route_refused");
  expect(unknown.sent).toEqual([]);

  for (const hop of [EKUBO_BRIDGED_USDC, MAINNET_TOKENS.eth.address]) {
    const through = await conversionShop({ usdc: 3_000_000n }, 10n ** 18n);
    through.quotes.route = [
      { ...SAFE_POOL, token1: hop },
      { ...SAFE_POOL, token0: hop },
    ];
    await convertShopPayments(through.world);
    expect(through.sent).toHaveLength(2);
  }
});

const RECEIVER_KEY = "0x2bd4e10e4f8bd6c1d6cf2c5f0e6f0e10a7d43a0a29f61b2f0a8ac6c9b1e6d7c";
const OUTSIDE_EXECUTION = {
  types: {
    StarknetDomain: [
      { name: "name", type: "shortstring" },
      { name: "version", type: "shortstring" },
      { name: "chainId", type: "shortstring" },
      { name: "revision", type: "shortstring" },
    ],
    Conversion: [{ name: "step", type: "shortstring" }],
  },
  primaryType: "Conversion",
  domain: { name: "Account.execute_from_outside", version: "2", chainId: "SN_MAIN", revision: "1" },
  message: { step: "convert" },
} as unknown as BuiltExecution;

const sponsoredReceiver = () => {
  const publicKey = ec.starkCurve.getStarkKey(RECEIVER_KEY);
  const receiver = keyAccountDeployment(publicKey).address;
  const state = { deployed: false, succeeds: true };
  const built: { wallet: string; calls: unknown; deployment: WalletDeployment | null; payer: GasPayer }[] = [];
  const executed: { signature: string[]; deployment: WalletDeployment | null; payer: GasPayer }[] = [];
  const chain = {
    isDeployed: async () => state.deployed,
    succeeded: async () => state.succeeds,
    paymaster: {
      canSponsor: true,
      build: async (wallet: string, calls: unknown, deployment: WalletDeployment | null, payer: GasPayer) => {
        built.push({ wallet, calls, deployment, payer });
        return { typedData: OUTSIDE_EXECUTION, fee: null };
      },
      execute: async (
        _wallet: string,
        _typedData: BuiltExecution,
        signature: string[],
        deployment: WalletDeployment | null,
        payer: GasPayer,
      ) => {
        executed.push({ signature, deployment, payer });
        state.deployed = true;
        return `0x${executed.length}`;
      },
    },
  };
  return {
    publicKey,
    receiver,
    state,
    built,
    executed,
    chain,
    send: sponsoredKeyAccountSender(chain, RECEIVER_KEY, receiver),
  };
};

it("sends each conversion as the sponsored paymaster's outside execution signed by the receiving key, deploying the account with its first send, so the account never holds STRK", async () => {
  const { publicKey, receiver, built, executed, send } = sponsoredReceiver();
  const calls = [{ contractAddress: LORDS_ADDRESS, entrypoint: "transfer", calldata: [TREASURY, "1", "0"] }];
  expect(await send(calls)).toBe("0x1");
  expect(await send(calls)).toBe("0x2");
  const deployment = {
    address: receiver,
    class_hash: KEY_ACCOUNT_CLASS_HASH,
    salt: `0x${BigInt(publicKey).toString(16)}`,
    calldata: [`0x${BigInt(publicKey).toString(16)}`],
    version: 1,
  };
  expect(built).toEqual([
    { wallet: receiver, calls, deployment, payer: "sponsor" },
    { wallet: receiver, calls, deployment: null, payer: "sponsor" },
  ]);
  expect(executed.map(({ deployment, payer }) => ({ deployment, payer }))).toEqual([
    { deployment, payer: "sponsor" },
    { deployment: null, payer: "sponsor" },
  ]);
  const digest = typedData.getMessageHash(OUTSIDE_EXECUTION, receiver);
  for (const { signature } of executed) {
    const [r, s] = signature.map(BigInt);
    expect(
      ec.starkCurve.verify(new ec.starkCurve.Signature(r!, s!), digest, ec.starkCurve.getPublicKey(RECEIVER_KEY)),
    ).toBe(true);
  }
});

it("fails a sponsored send that did not succeed, and refuses a receiving key that is not the address book's receiver", async () => {
  const { state, chain, send } = sponsoredReceiver();
  state.succeeds = false;
  await expect(send([])).rejects.toThrow("sponsored_send_failed: 0x1");
  expect(() => sponsoredKeyAccountSender(chain, RECEIVER_KEY, "0x5e1")).toThrow("sponsored_account_key_mismatch");
});

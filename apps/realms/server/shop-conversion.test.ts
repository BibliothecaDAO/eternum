import { expect, it } from "vitest";
import {
  EKUBO_BRIDGED_USDC,
  EKUBO_ROUTER,
  LORDS_ADDRESS,
  MAINNET_TOKENS,
  type LordsCall,
  type PoolKey,
} from "@realms-world/chain";

import { convertShopPayments, type ShopConversionWorld } from "./shop-conversion";
import { createTestD1 } from "./test-d1";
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

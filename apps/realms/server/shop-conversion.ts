import {
  convertCalls,
  convertRoutesFit,
  ekuboExactIn,
  isMainnetLords,
  lordsSplitCalls,
  MAINNET_TOKENS,
  shopReceiverOf,
  splitLordsPayment,
  withSlippageDown,
  type ConvertRoute,
  type LordsCall,
} from "@realms-world/chain";
import { Account, RpcProvider } from "starknet";

import type { IdentityEnv } from "./env";
import { lordsPayeeOf, type LordsPayee } from "./fragment-payments";
import { identityL2Configuration } from "./l2";

const CONVERSION_SLIPPAGE_BPS = 100n;
const CONVERSION_EVERY_SECONDS = 86_400;
const EARLY_CONVERSION_USDC = 50_000_000n;
const USDC = MAINNET_TOKENS.usdc.address;

export interface ShopConversionWorld {
  db: D1Database;
  payee: LordsPayee;
  readBalance: (token: string) => Promise<bigint>;
  quoteLords: (usdc: bigint) => Promise<{ routes: ConvertRoute[]; amountOut: bigint }>;
  send: (calls: LordsCall[]) => Promise<string>;
  now: () => number;
}

interface Conversion {
  usdcSold: bigint;
  swapTransaction: string | null;
  lordsSplit: bigint;
  treasuryWei: bigint;
  burnerWei: bigint;
  splitTransaction: string | null;
}

export async function convertShopPayments(world: ShopConversionWorld): Promise<void> {
  const usdc = await world.readBalance(USDC);
  if (!(await isConversionDue(world, usdc))) return;
  const swapTransaction = usdc > 0n ? await sellUsdcForLords(world, usdc) : null;
  const lords = await world.readBalance(world.payee.token);
  const split = splitLordsPayment(lords);
  const splitTransaction = lords > 0n ? await world.send(splitCallsOf(world.payee, split)) : null;
  await writeConversion(world, {
    usdcSold: usdc,
    swapTransaction,
    lordsSplit: lords,
    treasuryWei: split.treasuryWei,
    burnerWei: split.veLordsWei,
    splitTransaction,
  });
}

const isConversionDue = async (world: ShopConversionWorld, usdc: bigint) => {
  if (usdc >= EARLY_CONVERSION_USDC) return true;
  const last = await world.db
    .prepare(`SELECT max("ran_at") AS "ranAt" FROM "shop_conversions"`)
    .first<{ ranAt: number | null }>();
  return last?.ranAt == null || world.now() - last.ranAt >= CONVERSION_EVERY_SECONDS;
};

async function sellUsdcForLords(world: ShopConversionWorld, usdc: bigint): Promise<string> {
  const quote = await world.quoteLords(usdc);
  if (!convertRoutesFit(quote.routes)) throw new Error("shop_conversion_route_refused");
  const sell = {
    token: USDC,
    amount: usdc,
    routes: quote.routes,
    minimum: withSlippageDown(quote.amountOut, CONVERSION_SLIPPAGE_BPS),
  };
  return world.send(convertCalls([sell], world.payee.token));
}

const splitCallsOf = (payee: LordsPayee, split: ReturnType<typeof splitLordsPayment>) =>
  lordsSplitCalls({ ...payee, ...split });

const writeConversion = (world: ShopConversionWorld, conversion: Conversion) =>
  world.db
    .prepare(
      `INSERT INTO "shop_conversions" ("ran_at", "usdc_sold", "swap_transaction", "lords_split", "treasury_wei",
       "burner_wei", "split_transaction") VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      world.now(),
      conversion.usdcSold.toString(),
      conversion.swapTransaction,
      conversion.lordsSplit.toString(),
      conversion.treasuryWei.toString(),
      conversion.burnerWei.toString(),
      conversion.splitTransaction,
    )
    .run();

export const shopConversionWorldOf = (
  env: Pick<IdentityEnv, "DB" | "ENVIRONMENT" | "L2_RPC_URL" | "SHOP_RECEIVER_KEY">,
): ShopConversionWorld | null => {
  const receiver = shopReceiverOf(env.ENVIRONMENT);
  const payee = lordsPayeeOf(env);
  if (!receiver || !env.SHOP_RECEIVER_KEY || !isMainnetLords(payee.token)) return null;
  const provider = new RpcProvider({ nodeUrl: identityL2Configuration(env).rpcUrl, blockIdentifier: "latest" });
  const account = new Account({ provider, address: receiver, signer: env.SHOP_RECEIVER_KEY });
  return {
    db: env.DB,
    payee,
    readBalance: async (token) => {
      const [low = "0x0", high = "0x0"] = await provider.callContract({
        contractAddress: token,
        entrypoint: "balance_of",
        calldata: [receiver],
      });
      return BigInt(low) + (BigInt(high) << 128n);
    },
    quoteLords: (usdc) => ekuboExactIn({ input: USDC, amountIn: usdc, output: payee.token }),
    send: async (calls) => {
      const { transaction_hash: hash } = await account.execute(calls);
      const receipt = await provider.waitForTransaction(hash, { errorStates: [] });
      if (!receipt.isSuccess()) throw new Error(`shop_conversion_transaction_failed: ${hash}`);
      return hash;
    },
    now: () => Math.floor(Date.now() / 1000),
  };
};

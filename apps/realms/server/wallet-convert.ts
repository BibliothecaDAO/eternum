import {
  CONVERT_CALLS_PER_SELL,
  CONVERT_MAX_POOLS,
  CONVERT_MAX_ROUTES,
  CONVERT_MAX_SELLS,
  CONVERT_TARGETS,
  EKUBO_ROUTER,
  isConvertPool,
  MAINNET_TOKENS,
} from "@realms-world/chain";
import { hash } from "starknet";

export interface WalletCall {
  to: string;
  selector: string;
  calldata: readonly string[];
}

const SELECTORS = {
  transfer: BigInt(hash.getSelectorFromName("transfer")),
  swap: BigInt(hash.getSelectorFromName("multi_multihop_swap")),
  clearMinimum: BigInt(hash.getSelectorFromName("clear_minimum")),
  clear: BigInt(hash.getSelectorFromName("clear")),
};
const ROUTER = BigInt(EKUBO_ROUTER);
const TARGETS = new Set<bigint>(CONVERT_TARGETS.map((key) => BigInt(MAINNET_TOKENS[key].address)));
const FELTS_PER_POOL = 8;
const U128 = (1n << 128n) - 1n;

export const isWalletConvert = (calls: readonly WalletCall[], walletTokens: ReadonlySet<bigint>): boolean => {
  const sells = calls.length / CONVERT_CALLS_PER_SELL;
  if (!Number.isInteger(sells) || sells < 1 || sells > CONVERT_MAX_SELLS) return false;
  const target = feltAt(calls[2]!.calldata, 0);
  if (target === null || !TARGETS.has(target)) return false;
  const sold = new Set<bigint>();
  for (let sell = 0; sell < sells; sell += 1) {
    const [transfer, swap, minimum, clear] = calls.slice(
      sell * CONVERT_CALLS_PER_SELL,
      (sell + 1) * CONVERT_CALLS_PER_SELL,
    );
    const token = BigInt(transfer!.to);
    const amount = transferToRouter(transfer!);
    const isSell =
      walletTokens.has(token) &&
      token !== target &&
      !sold.has(token) &&
      amount !== null &&
      isRouterCall(swap!, SELECTORS.swap) &&
      swapSellsExactly(swap!.calldata, token, amount, walletTokens) &&
      isRouterCall(minimum!, SELECTORS.clearMinimum) &&
      minimum!.calldata.length === 3 &&
      feltAt(minimum!.calldata, 0) === target &&
      isRouterCall(clear!, SELECTORS.clear) &&
      clear!.calldata.length === 1 &&
      feltAt(clear!.calldata, 0) === token;
    if (!isSell) return false;
    sold.add(token);
  }
  return true;
};

const isRouterCall = (call: WalletCall, selector: bigint) =>
  BigInt(call.to) === ROUTER && BigInt(call.selector) === selector;

const transferToRouter = (call: WalletCall): bigint | null => {
  if (BigInt(call.selector) !== SELECTORS.transfer || call.calldata.length !== 3) return null;
  const [to, low, high] = call.calldata.map(BigInt);
  return to === ROUTER && low! <= U128 && high! <= U128 ? low! + (high! << 128n) : null;
};

const swapSellsExactly = (
  calldata: readonly string[],
  token: bigint,
  amount: bigint,
  walletTokens: ReadonlySet<bigint>,
): boolean => {
  const felts = calldata.map(BigInt);
  let at = 0;
  const next = () => felts[at++];
  const routes = next();
  if (routes === undefined || routes < 1n || routes > BigInt(CONVERT_MAX_ROUTES)) return false;
  let sum = 0n;
  for (let route = 0n; route < routes; route += 1n) {
    const pools = next();
    if (pools === undefined || pools < 1n || pools > BigInt(CONVERT_MAX_POOLS)) return false;
    for (let index = 0n; index < pools; index += 1n) {
      const key = felts.slice(at, at + FELTS_PER_POOL);
      at += FELTS_PER_POOL;
      if (key.length !== FELTS_PER_POOL) return false;
      const [token0, token1, fee, tickSpacing, extension] = key.map((felt) => `0x${felt.toString(16)}`);
      const pool = {
        token0: token0!,
        token1: token1!,
        fee: BigInt(fee!),
        tickSpacing: BigInt(tickSpacing!),
        extension: extension!,
      };
      if (!isConvertPool(pool, walletTokens)) return false;
    }
    const [specified, magnitude, sign] = [next(), next(), next()];
    if (specified !== token || magnitude === undefined || magnitude > U128 || sign !== 0n) return false;
    sum += magnitude;
  }
  return at === felts.length && sum === amount;
};

const feltAt = (calldata: readonly string[], index: number): bigint | null => {
  const felt = calldata[index];
  return felt === undefined ? null : BigInt(felt);
};

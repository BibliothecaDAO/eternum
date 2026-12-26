import { type Call, hash, num, type ProviderInterface } from "starknet";

import { raceCalldata } from "@realms-world/value-ledger";
import { decodeRaceReward, decodeRaceSeason } from "@realms-world/value-ledger/codecs";

import { formatPurse, formatTokenBalance, formatTokenShort, tokenBalanceFractionDigits } from "@bibliothecadao/types";

import { L2_RACE_REWARDS, l2Provider } from "@/runtime/l2-rpc";

/**
 * The client's side of GameLedger on Starknet: the reads the value screens show and the calls a player's own wallet
 * signs, on the environment's one ledger, decoded by the ledger's one codec module.
 */

const LORDS_DECIMALS = 18;
const LORDS_UNIT = 10n ** BigInt(LORDS_DECIMALS);

export const wholeLordsOf = (wei: bigint): number => Number(wei / LORDS_UNIT);

export const lordsTextOf = (wei: bigint): string => tokenBalanceTextOf(wei, LORDS_DECIMALS);

export const lordsShortTextOf = (wei: bigint): string => formatTokenShort(tokenTextOf(wei, LORDS_DECIMALS));

export const lordsPurseTextOf = (wei: bigint): string => formatPurse(tokenTextOf(wei, LORDS_DECIMALS));

export const tokenBalanceTextOf = (units: bigint, decimals: number): string =>
  formatTokenBalance(tokenTextOf(units, decimals));

export const tokenNeededTextOf = (units: bigint, decimals: number): string => {
  const unit = 10n ** BigInt(decimals);
  const shownDigits = Math.min(decimals, tokenBalanceFractionDigits(units / unit));
  const step = 10n ** BigInt(decimals - shownDigits);
  return tokenBalanceTextOf(((units + step - 1n) / step) * step, decimals);
};

export const tokenUnitsOf = (typed: string, decimals: number): bigint | null => {
  const match = new RegExp(`^(\\d+)(?:\\.(\\d{1,${decimals}}))?$`).exec(typed.trim());
  if (!match) return null;
  return BigInt(match[1]!) * 10n ** BigInt(decimals) + BigInt((match[2] ?? "").padEnd(decimals, "0"));
};

export const tokenTextOf = (units: bigint, decimals: number): string => {
  const unit = 10n ** BigInt(decimals);
  const fraction = (units % unit).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${units / unit}.${fraction}` : String(units / unit);
};

/**
 * Wei as LORDS to two decimals, for a network fee and what pays it: a fee rounded up, so the most shown is never under
 * what it may take; a balance rounded down, so what is shown held is never more than is.
 */
export const lordsCentsTextOf = (wei: bigint, rounding: "up" | "down"): string => {
  const cent = LORDS_UNIT / 100n;
  const cents = rounding === "up" ? (wei + cent - 1n) / cent : wei / cent;
  return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
};

const RACE_PAID = hash.getSelectorFromName("RacePaid");

const u256 = (value: bigint) => [String(value & ((1n << 128n) - 1n)), String(value >> 128n)];

export const transferCall = (token: string, recipient: string, amount: bigint): Call => ({
  contractAddress: token,
  entrypoint: "transfer",
  calldata: [recipient, ...u256(amount)],
});

export interface RacePayment {
  transactionHash: string;
  paidAt: number | null;
}

export const raceRewardsReader = (provider: ProviderInterface, raceRewards: string) => {
  const view = (entrypoint: string, calldata: string[]) =>
    provider.callContract({ contractAddress: raceRewards, entrypoint, calldata });
  const timeOfBlock = async (blockHash: string | undefined): Promise<number | null> => {
    if (!blockHash) return null;
    const block = await provider.getBlockWithTxHashes(blockHash).catch(() => null);
    return block?.timestamp ?? null;
  };
  return {
    raceSeason: async (shard: string, seasonId: number) =>
      decodeRaceSeason(await view("get_race", raceCalldata("get_race", { shard, season_id: seasonId }))),
    raceReward: async (shard: string, seasonId: number, home: number) =>
      decodeRaceReward(
        await view("get_race_reward", raceCalldata("get_race_reward", { shard, season_id: seasonId, home })),
      ),
    racePayment: async (
      shard: string,
      seasonId: number,
      home: number,
      fromBlock: number,
    ): Promise<RacePayment | null> => {
      const { events } = await provider.getEvents({
        address: raceRewards,
        from_block: { block_number: fromBlock },
        to_block: "latest",
        keys: [[RACE_PAID], [num.toHex(shard)], [num.toHex(seasonId)], [num.toHex(home)]],
        chunk_size: 10,
      });
      const [paid] = events;
      if (!paid) return null;
      return { transactionHash: paid.transaction_hash, paidAt: await timeOfBlock(paid.block_hash) };
    },
  };
};

export const environmentRaceRewards = () =>
  L2_RACE_REWARDS === null ? null : { address: L2_RACE_REWARDS, ...raceRewardsReader(l2Provider(), L2_RACE_REWARDS) };

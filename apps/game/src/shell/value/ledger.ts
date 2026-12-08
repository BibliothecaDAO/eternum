import { type Call, hash, num, type ProviderInterface } from "starknet";

import { raceCalldata } from "@realms-world/value-ledger";
import {
  decodeFrontierSeason,
  decodeRaceReward,
  decodeRaceSeason,
  decodeWithdrawalPayment,
} from "@realms-world/value-ledger/codecs";

import { formatTokenBalance, formatTokenShort, tokenBalanceFractionDigits } from "@bibliothecadao/types";

import { L2_LEDGER, L2_RACE_REWARDS, l2Provider } from "@/runtime/l2-rpc";

/**
 * The client's side of GameLedger on Starknet: the reads the value screens show and the calls a player's own wallet
 * signs, on the environment's one ledger, decoded by the ledger's one codec module.
 */

const LORDS_DECIMALS = 18;
const LORDS_UNIT = 10n ** BigInt(LORDS_DECIMALS);

export const lordsTextOf = (wei: bigint): string => tokenBalanceTextOf(wei, LORDS_DECIMALS);

export const lordsShortTextOf = (wei: bigint): string => formatTokenShort(tokenTextOf(wei, LORDS_DECIMALS));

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

const WITHDRAWAL_PAID = hash.getSelectorFromName("WithdrawalPaid");
const RACE_PAID = hash.getSelectorFromName("RacePaid");

const u256 = (value: bigint) => [String(value & ((1n << 128n) - 1n)), String(value >> 128n)];

export const transferCall = (token: string, recipient: string, amount: bigint): Call => ({
  contractAddress: token,
  entrypoint: "transfer",
  calldata: [recipient, ...u256(amount)],
});

export const ledgerReader = (provider: ProviderInterface, ledger: string) => {
  const view = (entrypoint: string, calldata: string[]) =>
    provider.callContract({ contractAddress: ledger, entrypoint, calldata });
  const balanceOf = async (token: string, owner: string) => {
    const [low, high] = await provider.callContract({
      contractAddress: token,
      entrypoint: "balance_of",
      calldata: [owner],
    });
    return BigInt(low) + (BigInt(high) << 128n);
  };
  return {
    lordsToken: async () => (await view("lords", []))[0],
    balanceOf,
    /**
     * A Frontier season's claims on the ledger: the moment its unpaid withdrawals lapse (the game's end and its claim
     * window), and whether it has closed, its unpaid withdrawals then void and returned to the treasury.
     */
    frontierClaims: async (shard: string, seasonId: number) => {
      const [deadline, season] = await Promise.all([
        view("frontier_claim_deadline", [shard, String(seasonId)]),
        view("get_frontier", [shard, String(seasonId)]),
      ]);
      return { deadline: Number(BigInt(deadline[0]!)), closed: decodeFrontierSeason(season).closed };
    },
    /** Whether the ledger has paid a withdrawal's claim; one it has no report of yet is unpaid. */
    paid: async (shard: string, claimId: string) =>
      decodeWithdrawalPayment(await view("get_payment", [shard, claimId]))?.paid ?? false,
    /** The Starknet transaction that paid a claim: its WithdrawalPaid event, searched from the block the claim was made at. */
    paymentTransaction: async (shard: string, claimId: string, fromBlock: number): Promise<string | null> => {
      const { events } = await provider.getEvents({
        address: ledger,
        from_block: { block_number: fromBlock },
        to_block: "latest",
        keys: [[WITHDRAWAL_PAID], [num.toHex(shard)], [num.toHex(claimId)]],
        chunk_size: 10,
      });
      return events[0]?.transaction_hash ?? null;
    },
  };
};

/**
 * The environment's one ledger and its reads (the address from its address book, never from a service's reply); null
 * until the ledger is deployed on the environment's L2, when every paid surface shows that it cannot be read.
 */
export const environmentLedger = () =>
  L2_LEDGER === null ? null : { address: L2_LEDGER, ...ledgerReader(l2Provider(), L2_LEDGER) };

const raceRewardsReader = (provider: ProviderInterface, raceRewards: string) => {
  const view = (entrypoint: string, calldata: string[]) =>
    provider.callContract({ contractAddress: raceRewards, entrypoint, calldata });
  return {
    raceSeason: async (shard: string, seasonId: number) =>
      decodeRaceSeason(await view("get_race", raceCalldata("get_race", { shard, season_id: seasonId }))),
    raceReward: async (shard: string, seasonId: number, home: number) =>
      decodeRaceReward(
        await view("get_race_reward", raceCalldata("get_race_reward", { shard, season_id: seasonId, home })),
      ),
    racePaymentTransaction: async (
      shard: string,
      seasonId: number,
      home: number,
      fromBlock: number,
    ): Promise<string | null> => {
      const { events } = await provider.getEvents({
        address: raceRewards,
        from_block: { block_number: fromBlock },
        to_block: "latest",
        keys: [[RACE_PAID], [num.toHex(shard)], [num.toHex(seasonId)], [num.toHex(home)]],
        chunk_size: 10,
      });
      return events[0]?.transaction_hash ?? null;
    },
  };
};

export const environmentRaceRewards = () =>
  L2_RACE_REWARDS === null ? null : { address: L2_RACE_REWARDS, ...raceRewardsReader(l2Provider(), L2_RACE_REWARDS) };

import { isSeasonGame } from "@bibliothecadao/types";
import { Account, cairo, hash, type RpcProvider } from "starknet";
import {
  RACE_CLAIM_WINDOW_SECONDS,
  decodeRaceReward,
  decodeRaceSeason,
  raceCalldata,
  readConfirmedLedgerHead,
  readFinalLedgerHead,
  rpcAt,
} from "@realms-world/value-ledger";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "@realms-world/value-ledger/payout-wallet";
import { rpcBatch } from "../../../packages/value-ledger/src/rpc";
import { SHARD_RPC_MAX_BATCH_CALLS } from "../../../packages/value-ledger/src/shard-rpc-limits";
import { CosignerRefusal, CosignerWait, type PermanentCosignerRefusal, type RaceCosigner } from "./cosigner-client";
import { NO_PAYOUT_WALLET, type PayoutAnswer } from "./payout-answers";
import { closedRace, type FinalEvidence, type FinalFacts } from "./final-facts";
import { readFrontierGames } from "./frontier-games";
import { owedRace, readRaceHoldings, type FinishedRace, type OwedRaceReward, type RaceHoldings } from "./race-facts";
import { forEachGame } from "./shard-jobs";
import type { ShardConnection } from "./shard-rpc";
import { optionalRow, readConfirmedSnapshot } from "./shard-snapshot";

const RACE_PAYMENTS_PER_TICK = 20;
const WALLETS_PER_READ = 100;

export interface RaceSettlement {
  chainId: string;
  gameId: number;
  holdings: RaceHoldings;
}

type PricedRace = Omit<RaceSettlement, "holdings"> & { race: FinishedRace };

type UnpaidRaceReason =
  | typeof NO_PAYOUT_WALLET
  | "identity_unavailable"
  | typeof CosignerWait.reason
  | PermanentCosignerRefusal;
type UnpaidRaceReward = RaceReceipt["unpaid"][number];

export interface RaceReceipt {
  chainId: string;
  gameId: number;
  closedAt: number;
  unpaid: { home: string; owner: string; amount: string; reason: UnpaidRaceReason }[];
}

interface RaceLedger {
  rpcUrl: string;
  rewardsAddress: string | null;
  accountAddress: string;
  privateKey: string;
  unfundedIsFault: boolean;
}

interface RacePorts {
  cosigner: RaceCosigner;
  payoutWallets(owners: readonly string[]): Promise<Record<string, string | null>>;
  keepReceipt(receipt: RaceReceipt): Promise<void>;
  noteAnswers(answers: readonly PayoutAnswer[]): Promise<void>;
}

type FundedRaceLedger = RaceLedger & { rewardsAddress: string };
type RaceCall = { entrypoint: string; calldata: string[] };

export const raceReceiptKey = (chainId: string, gameId: number) => `race-unpaid:${BigInt(chainId)}:${gameId}`;

const racePrize = (gameId: number, home: string | bigint) => `race prize, game ${gameId}, home ${home}`;

export async function settleFinishedRaces(
  connection: ShardConnection,
  heraldUrl: string,
  finals: FinalFacts,
  settle: (settlement: RaceSettlement) => Promise<FinalEvidence | null>,
) {
  const { games } = await readFrontierGames(connection, heraldUrl);
  const seasons = games.filter((game) => isSeasonGame(game.name));
  return forEachGame(seasons, (game) => settleGameRace(connection, heraldUrl, finals, game.game_id, settle));
}

async function settleGameRace(
  connection: ShardConnection,
  heraldUrl: string,
  finals: FinalFacts,
  gameId: number,
  settle: (settlement: RaceSettlement) => Promise<FinalEvidence | null>,
) {
  const closed = closedRace(connection.chainId, gameId);
  if (await finals.has(closed)) return;
  if (!(await hasRaceResult(connection, heraldUrl, gameId))) return;
  const holdings = await readRaceHoldings(connection, heraldUrl, gameId);
  if (!holdings) return;
  const evidence = await settle({ chainId: connection.chainId, gameId, holdings });
  if (evidence) await finals.mark(closed, evidence);
}

async function hasRaceResult(connection: ShardConnection, heraldUrl: string, gameId: number) {
  return !!optionalRow(await readConfirmedSnapshot(connection, heraldUrl, gameId, ["RaceResult"]), "RaceResult");
}

export async function settleRace(
  ledger: RaceLedger,
  settlement: RaceSettlement,
  ports: RacePorts,
): Promise<FinalEvidence | null> {
  if (!isDeployed(ledger)) return refuseUnfunded(ledger, settlement);
  const provider = rpcAt(ledger.rpcUrl);
  const head = await readConfirmedLedgerHead(provider);
  const season = await readRaceSeason(provider, ledger, settlement, head.number);
  if (season.closed) return finalEvidence(provider, ledger, settlement, (final) => final.closed);
  if (!season.funded && owesNobody(settlement))
    return finalEvidence(provider, ledger, settlement, (final) => !final.funded);
  if (!season.funded) return refuseUnfunded(ledger, settlement);
  const priced = {
    chainId: settlement.chainId,
    gameId: settlement.gameId,
    race: owedRace(settlement.holdings, season.pool),
  };
  const { race } = priced;
  if (!season.posted) {
    await sendRaceCalls(ledger, provider, [await postCall(priced, ports.cosigner)]);
    return null;
  }
  if (season.total !== race.total) throw new Error("race_post_differs");
  const paid = season.paid === 0n ? new Set<bigint>() : await paidHomes(ledger, priced, head.number);
  const owed = startingAt(
    race.rewards.filter((reward) => !paid.has(reward.home)),
    head.number * RACE_PAYMENTS_PER_TICK,
  );
  await ports.noteAnswers([...paid].map((home) => ({ payout: racePrize(settlement.gameId, home), reason: null })));
  const windowOver = head.time >= season.postedAt + RACE_CLAIM_WINDOW_SECONDS;
  const waitsOver = head.time >= season.postedAt + RACE_CLAIM_WINDOW_SECONDS + PAYOUT_WALLET_CHANGE_SECONDS;
  const paying = await payOwedRewards(ledger, provider, priced, owed, ports, waitsOver);
  if (paying.unpaid.some(({ reason }) => reason === "identity_unavailable"))
    throw new Error("race_close_awaits_identity");
  if (paying.more || paying.waiting > 0 || (paying.unpaid.length > 0 && !windowOver)) return null;
  await ports.noteAnswers(
    paying.unpaid.map(({ home }) => ({ payout: racePrize(settlement.gameId, home), reason: null })),
  );
  await ports.keepReceipt({
    chainId: settlement.chainId,
    gameId: settlement.gameId,
    closedAt: head.time,
    unpaid: [...paying.unpaid].sort((left, right) => (BigInt(left.home) < BigInt(right.home) ? -1 : 1)),
  });
  await sendRaceCalls(ledger, provider, [
    { entrypoint: "close_race", calldata: raceCalldata("close_race", raceKey(settlement)) },
  ]);
  return null;
}

const isDeployed = (ledger: RaceLedger): ledger is FundedRaceLedger => ledger.rewardsAddress !== null;

const owesNobody = ({ holdings }: RaceSettlement) => holdings.pools.every((pool) => pool.holdings.length === 0);

function refuseUnfunded(ledger: RaceLedger, settlement: RaceSettlement): null {
  if (ledger.unfundedIsFault && !owesNobody(settlement)) throw new Error("race_unfunded");
  return null;
}

const raceKey = ({ chainId, gameId }: Pick<RaceSettlement, "chainId" | "gameId">) => ({
  shard: chainId,
  season_id: gameId,
});

async function readRaceSeason(
  provider: RpcProvider,
  ledger: FundedRaceLedger,
  settlement: RaceSettlement,
  block: number,
) {
  return decodeRaceSeason(
    await provider.callContract(
      {
        contractAddress: ledger.rewardsAddress,
        entrypoint: "get_race",
        calldata: raceCalldata("get_race", raceKey(settlement)),
      },
      block,
    ),
  );
}

async function finalEvidence(
  provider: RpcProvider,
  ledger: FundedRaceLedger,
  settlement: RaceSettlement,
  holds: (season: Awaited<ReturnType<typeof readRaceSeason>>) => boolean,
) {
  const final = await readFinalLedgerHead(provider);
  const season = await readRaceSeason(provider, ledger, settlement, final.number);
  return holds(season) ? { block: final.number, hash: final.hash } : null;
}

async function paidHomes(ledger: FundedRaceLedger, settlement: PricedRace, block: number) {
  const homes = settlement.race.rewards.map((reward) => reward.home);
  const selector = hash.getSelectorFromName("get_race_reward");
  const paid = new Set<bigint>();
  for (let start = 0; start < homes.length; start += SHARD_RPC_MAX_BATCH_CALLS) {
    const batch = homes.slice(start, start + SHARD_RPC_MAX_BATCH_CALLS);
    const rewards = await rpcBatch<string[]>(
      ledger.rpcUrl,
      "starknet_call",
      batch.map((home) => ({
        request: {
          contract_address: ledger.rewardsAddress,
          entry_point_selector: selector,
          calldata: raceCalldata("get_race_reward", { ...raceKey(settlement), home }).map(hexFelt),
        },
        block_id: { block_number: block },
      })),
    );
    rewards.forEach((fields, index) => {
      if (decodeRaceReward(fields)) paid.add(batch[index]!);
    });
  }
  return paid;
}

const startingAt = <T>(items: readonly T[], offset: number): T[] => {
  const start = items.length === 0 ? 0 : offset % items.length;
  return [...items.slice(start), ...items.slice(0, start)];
};

const hexFelt = (value: string | number | bigint) => `0x${BigInt(value).toString(16)}`;

const unpaidReward = (reward: OwedRaceReward, reason: UnpaidRaceReason): UnpaidRaceReward => ({
  home: String(reward.home),
  owner: reward.owner,
  amount: String(reward.amount),
  reason,
});

type PayoutWallet = { address: string } | { reason: UnpaidRaceReason };

async function payoutWalletsOrReasons(ports: RacePorts, owed: readonly OwedRaceReward[]) {
  const owners = [...new Set(owed.map(({ owner }) => owner))];
  const answers = new Map<string, PayoutWallet>();
  for (let start = 0; start < owners.length; start += WALLETS_PER_READ) {
    const chunk = owners.slice(start, start + WALLETS_PER_READ);
    const wallets = await ports.payoutWallets(chunk).catch(() => null);
    for (const owner of chunk) answers.set(owner, payoutWalletOrReason(wallets, owner));
  }
  return answers;
}

const payoutWalletOrReason = (wallets: Record<string, string | null> | null, owner: string): PayoutWallet => {
  if (wallets === null) return { reason: "identity_unavailable" };
  const address = wallets[owner];
  return address ? { address } : { reason: NO_PAYOUT_WALLET };
};

async function payOwedRewards(
  ledger: FundedRaceLedger,
  provider: RpcProvider,
  settlement: PricedRace,
  owed: readonly OwedRaceReward[],
  ports: RacePorts,
  waitsOver: boolean,
) {
  const calls: RaceCall[] = [];
  const unpaid: UnpaidRaceReward[] = [];
  const answers: PayoutAnswer[] = [];
  const note = ({ home }: OwedRaceReward, reason: string | null) =>
    answers.push({ payout: racePrize(settlement.gameId, home), reason });
  let waiting = 0;
  let failure: unknown;
  let failures = 0;
  let asked = 0;
  const stopped = () => Math.max(calls.length, waiting, failures) >= RACE_PAYMENTS_PER_TICK;
  const wallets = await payoutWalletsOrReasons(ports, owed);
  for (; asked < owed.length && !stopped(); asked++) {
    const reward = owed[asked]!;
    const wallet = wallets.get(reward.owner)!;
    if ("reason" in wallet) {
      note(reward, wallet.reason);
      unpaid.push(unpaidReward(reward, wallet.reason));
      continue;
    }
    try {
      calls.push(await payCall(settlement, reward, wallet.address, ports.cosigner));
      note(reward, null);
    } catch (error) {
      if (error instanceof CosignerWait) {
        note(reward, error.message);
        if (waitsOver) unpaid.push(unpaidReward(reward, CosignerWait.reason));
        else waiting++;
        continue;
      }
      const reason = await standingRefusal(error, reward, wallet.address, ports);
      note(reward, reason ?? "cosigner_unavailable");
      if (reason) unpaid.push(unpaidReward(reward, reason));
      else {
        failure ??= error;
        failures++;
      }
    }
  }
  try {
    if (calls.length > 0) await sendRaceCalls(ledger, provider, calls);
  } finally {
    await ports.noteAnswers(answers);
  }
  if (failure) throw failure;
  return { unpaid, waiting, more: asked < owed.length };
}

async function standingRefusal(error: unknown, reward: OwedRaceReward, wallet: string, ports: RacePorts) {
  if (!(error instanceof CosignerRefusal)) return null;
  if (error.reason !== "cosigner_wallet_differs") return error.reason;
  const current = (await ports.payoutWallets([reward.owner]).catch(() => null))?.[reward.owner] ?? null;
  return current !== null && BigInt(current) === BigInt(wallet) ? error.reason : null;
}

async function postCall(settlement: PricedRace, cosigner: RaceCosigner): Promise<RaceCall> {
  const total = String(settlement.race.total);
  const signature = await cosigner.postRace({ shard: settlement.chainId, season: settlement.gameId, total });
  return {
    entrypoint: "post_race",
    calldata: raceCalldata("post_race", {
      ...raceKey(settlement),
      total: cairo.uint256(total),
      signature_r: signature.r,
      signature_s: signature.s,
    }),
  };
}

async function payCall(
  settlement: PricedRace,
  reward: OwedRaceReward,
  wallet: string,
  cosigner: RaceCosigner,
): Promise<RaceCall> {
  const terms = { home: String(reward.home), wallet, amount: String(reward.amount) };
  const signature = await cosigner.payRace({ shard: settlement.chainId, season: settlement.gameId, ...terms });
  return {
    entrypoint: "pay_race",
    calldata: raceCalldata("pay_race", {
      ...raceKey(settlement),
      home: terms.home,
      wallet,
      amount: cairo.uint256(terms.amount),
      signature_r: signature.r,
      signature_s: signature.s,
    }),
  };
}

async function sendRaceCalls(ledger: FundedRaceLedger, provider: RpcProvider, calls: readonly RaceCall[]) {
  const account = new Account({ provider, address: ledger.accountAddress, signer: ledger.privateKey });
  const tx = await account.execute(calls.map((call) => ({ contractAddress: ledger.rewardsAddress, ...call })));
  const receipt = await provider.waitForTransaction(tx.transaction_hash, { errorStates: [] });
  if (receipt.isReverted()) throw new Error("race_transaction_reverted", { cause: receipt.revert_reason });
}

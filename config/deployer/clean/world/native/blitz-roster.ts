import type { Account, RpcProvider } from "starknet";
import { nativeIdentifiers } from "../../../../../contracts/l3/world-native/schema/client.gen";
import schema from "../../../../../contracts/l3/world-native/schema/schema.json";
import { recordedRoster } from "../../../../../packages/value-ledger/src/blitz-roster";
import { waitForSuccess } from "../../shared/declare";

const SETTLEMENT_SLOT = schema.logicClasses.find(({ name }) => name === "settlement")!.slot;

export function readRoster(text: readonly string[]): bigint[] {
  const players = text.map((address) => {
    if (!/^0x[0-9a-fA-F]{1,64}$/.test(address) || BigInt(address) === 0n)
      throw new Error("A Blitz roster names each player by their game account address");
    return BigInt(address);
  });
  if (players.length === 0) throw new Error("A Blitz roster needs at least one player");
  if (new Set(players).size !== players.length) throw new Error("A Blitz roster names each player once");
  return players;
}

export async function recordBlitzRoster(
  provider: RpcProvider,
  authority: Pick<Account, "execute">,
  games: string,
  gameId: number,
  players: readonly bigint[],
): Promise<string | null> {
  const recorded = await recordedRoster(provider, games, gameId);
  if (recorded.length > 0) {
    refuseAnotherRoster(recorded, players);
    return null;
  }
  const { transaction_hash } = await authority.execute(rosterCall(games, gameId, players), { tip: 0 });
  await waitForSuccess(provider, transaction_hash);
  return transaction_hash;
}

export async function openBlitzSeason(
  provider: RpcProvider,
  authority: Pick<Account, "execute">,
  games: string,
  seasonGameId: number,
): Promise<string> {
  const { transaction_hash } = await authority.execute(authorityCall(games, [SEASON, seasonGameId]), { tip: 0 });
  await waitForSuccess(provider, transaction_hash);
  return transaction_hash;
}

const ROSTER = 0;
const SEASON = 1;

function rosterCall(games: string, gameId: number, players: readonly bigint[]) {
  return authorityCall(games, [ROSTER, gameId, players.length, ...players]);
}

function authorityCall(games: string, order: readonly (number | bigint)[]) {
  const inner = order.map(String);
  return {
    contractAddress: games,
    entrypoint: "authority_call",
    calldata: [String(nativeIdentifiers.family.BLITZ), String(SETTLEMENT_SLOT), String(inner.length), ...inner],
  };
}

function refuseAnotherRoster(recorded: readonly bigint[], players: readonly bigint[]) {
  if (recorded.length !== players.length || recorded.some((player) => !players.includes(player)))
    throw new Error("This game already holds another roster, and a recorded roster never changes");
}

import type { Account, RpcProvider } from "starknet";
import type { HeraldGameSnapshot } from "@bibliothecadao/eternum/game-sync";
import {
  nativeIdentifiers,
  NativeTileOccupier,
  type NativeModelName,
} from "../../../../../contracts/l3/world-native/schema/client.gen";
import schema from "../../../../../contracts/l3/world-native/schema/schema.json";
import wireIds from "../../../../../contracts/l3/world-native/schema/wire-ids.json";
import { waitForSuccess } from "../../shared/declare";

const SETTLEMENT_SLOT = schema.logicClasses.find(({ name }) => name === "settlement")!.slot;

export const SEATING_MODELS = [
  "GameRegistry",
  "PlayerEntry",
  "TileOccupancy",
] as const satisfies readonly NativeModelName[];

const LONGEST_WAIT_SECONDS = 600;

const OPERATOR_COMMANDS = ["SeatBlitzRoster", "RaiseHyperstructure"] as const;
type OperatorCommand = (typeof OPERATOR_COMMANDS)[number];

interface Site {
  alt: boolean;
  x: number;
  y: number;
}

export interface BlitzSeating {
  startSettlingAt: number;
  endAt: number;
  recorded: boolean;
  seated: bigint[];
  openSites: Site[];
}

export interface SeatingActions {
  read(): Promise<BlitzSeating>;
  record(): Promise<void>;
  seatEveryPlayer(command: readonly string[]): Promise<void>;
  raise(command: readonly string[]): Promise<void>;
  now(): Promise<number>;
  waitUntil(seconds: number): Promise<void>;
}

const wireIdOf = (name: OperatorCommand) => {
  const command = wireIds.commands.find((candidate) => candidate.name === name && !candidate.retired);
  if (!command) throw new Error(`${name} has no wire id`);
  return String(command.id);
};

const seatCommand = () => [wireIdOf("SeatBlitzRoster")];

const raiseCommand = ({ alt, x, y }: Site) => [wireIdOf("RaiseHyperstructure"), alt ? "1" : "0", String(x), String(y)];

export function rosterCall(games: string, gameId: number, players: readonly bigint[]) {
  const inner = [gameId, players.length, ...players].map(String);
  return {
    contractAddress: games,
    entrypoint: "authority_call",
    calldata: [String(nativeIdentifiers.family.BLITZ), String(SETTLEMENT_SLOT), String(inner.length), ...inner],
  };
}

export async function recordRoster(
  provider: RpcProvider,
  authority: Account,
  call: ReturnType<typeof rosterCall>,
): Promise<void> {
  const { transaction_hash } = await authority.execute(call, { tip: 0 });
  await waitForSuccess(provider, transaction_hash);
}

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

export function blitzSeatingOf(snapshot: Pick<HeraldGameSnapshot, "models">): BlitzSeating {
  const rows = (name: (typeof SEATING_MODELS)[number]) =>
    (snapshot.models.find(({ model }) => model === name)?.rows ?? []).map(({ value }) => value);
  const [game] = rows("GameRegistry");
  if (Number(game?.family) !== nativeIdentifiers.family.BLITZ) throw new Error("Not a Blitz game");
  const tiles = rows("TileOccupancy");
  const heldBy = (occupier: NativeTileOccupier) => tiles.filter(({ category }) => Number(category) === occupier);
  const reserved = heldBy(NativeTileOccupier.ReservedHyperstructure);
  const raised = heldBy(NativeTileOccupier.Hyperstructure);
  return {
    startSettlingAt: Number(game!.start_settling_at),
    endAt: Number(game!.end_at),
    recorded: reserved.length + raised.length > 0,
    seated: rows("PlayerEntry").map(({ owner }) => BigInt(String(owner))),
    openSites: reserved.map(({ alt, col, row }) => ({ alt: alt === true, x: Number(col), y: Number(row) })),
  };
}

export async function seatBlitzGame(actions: SeatingActions, players: readonly bigint[]): Promise<BlitzSeating> {
  let seating = await actions.read();
  if ((await actions.now()) >= seating.endAt) return seating;
  if (!seating.recorded) {
    await actions.record();
    seating = await actions.read();
  }
  refuseAnotherRoster(seating, players);
  if (seating.startSettlingAt - (await actions.now()) > LONGEST_WAIT_SECONDS) return seating;
  await actions.waitUntil(seating.startSettlingAt);
  if (seating.seated.length < players.length) {
    await actions.seatEveryPlayer(seatCommand());
    seating = await actions.read();
    refuseAnotherRoster(seating, players);
  }
  for (const site of seating.openSites) await actions.raise(raiseCommand(site));
  return actions.read();
}

function refuseAnotherRoster({ seated }: BlitzSeating, players: readonly bigint[]) {
  if (seated.length > players.length || seated.some((owner) => !players.includes(owner)))
    throw new Error("This game already seats another roster");
}

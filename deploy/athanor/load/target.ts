import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { openShard, readHerald, type Shard } from "@bibliothecadao/eternum/shard";
import { approveBotDevice, deviceKeyOf, joinRealmsAccount } from "@bibliothecadao/eternum/realms-account";
import type { HeraldGameDirectoryEntry } from "@bibliothecadao/eternum/game-sync";
import type { NativeWorldBindings } from "@bibliothecadao/types";
import { botRealmsId, playerAccountOn } from "../../../packages/identity/src/account";
import { ec, hash, RpcProvider, shortString, type Account } from "starknet";
import environments from "../../first/environments.json";
import bindingsFile from "../../../contracts/l3/world-native/schema/bindings.json";

export const bindings = bindingsFile as unknown as NativeWorldBindings;

const LOADABLE_CHAIN = BigInt(shortString.encodeShortString(environments.dev.chainName));

export interface Target {
  heraldUrl: string;
  identityUrl: string;
  gameId: number;
  seed: string;
  operatorToken: string;
}

export function assertLoadable(chainId: string): void {
  if (BigInt(chainId) !== LOADABLE_CHAIN)
    throw new Error(`The load test plays on ${environments.dev.chainName} alone, never on chain ${chainId}`);
}

export const openTarget = (heraldUrl: string): Promise<Shard> =>
  openShard(heraldUrl, bindings.schemaIdentity, (shard) => assertLoadable(shard.chainId));

export async function assertFrontierGame({ heraldUrl, gameId }: Pick<Target, "heraldUrl" | "gameId">): Promise<void> {
  const { games } = await readHerald(heraldUrl, "directory", {});
  assertTestGame(
    gameId,
    games.find((listed) => listed.game_id === gameId),
  );
}

export function assertTestGame(
  gameId: number,
  game: Pick<HeraldGameDirectoryEntry, "mode" | "status" | "dev_mode_on"> | undefined,
): void {
  if (game?.mode !== "frontier" || game.status === "Settled")
    throw new Error(`Game ${gameId} is not a Frontier game in play`);
  if (!game.dev_mode_on)
    throw new Error(`Game ${gameId} is a season for players: the load test plays sped-up games alone`);
}

export function readOrCreateSeed(path: string): string {
  if (!existsSync(path)) {
    const seed = `0x${Buffer.from(ec.starkCurve.utils.randomPrivateKey()).toString("hex")}`;
    writeFileSync(path, seed, { mode: 0o600, flag: "wx" });
  }
  chmodSync(path, 0o600);
  return readFileSync(path, "utf8").trim();
}

const labelOf = (player: number): string => shortString.encodeShortString(`load-${player + 1}`);

export const deviceOf = (seed: string, player: number) =>
  deviceKeyOf(`0x${ec.starkCurve.grindKey(hash.computePoseidonHash(seed, labelOf(player)))}`);

export const loadPlayersOn = (shard: Shard, count: number): Set<bigint> =>
  new Set(Array.from({ length: count }, (_, player) => BigInt(playerAccountOn(shard, botRealmsId(labelOf(player))))));

export function joinPlayer(shard: Shard, target: Target, player: number): Promise<Account> {
  const label = labelOf(player);
  return joinRealmsAccount({
    provider: new RpcProvider({ nodeUrl: shard.rpcUrl }),
    shard,
    realmsId: botRealmsId(label),
    device: deviceOf(target.seed, player),
    approve: approveBotDevice(
      { url: target.identityUrl, operatorToken: target.operatorToken },
      label,
      shard.contracts.games,
    ),
  });
}

#!/usr/bin/env bun
import { openBlitzSeason, readRoster, recordBlitzRoster } from "../world/native/blitz-roster";
import type { NativeWorldManifest } from "../world/native/types";
import { resolve } from "node:path";
import { RpcProvider } from "starknet";
import { readShardManifest } from "@realms-world/chain/shard-manifest";
import { assertProviderChain } from "@realms-world/chain";
import { parseArgs, type CliArgs } from "./args";
import { checkReleaseLine, runNativeDeployment } from "../world/native/cli";
import { catchUpCalls, catchUpCastles, catchUpRealms } from "../world/native/catch-up-castles";
import { createMadaraAccount } from "../shared/madara-account";
import { readHerald, type HeraldGameSnapshot } from "@bibliothecadao/eternum/game-sync";

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const supported = new Set([
    "artifacts",
    "seed",
    "manifest",
    "world-address-file",
    "rpc-url",
    "inspect",
    "preflight",
    "game-id",
    "launcher-key",
    "relay-key",
    "schema",
    "release",
    "release-facts",
    "catch-up-castles",
    "record-blitz-roster",
    "open-blitz-season",
  ]);
  for (const flag of Object.keys(args))
    if (!supported.has(flag)) throw new Error(`Unknown deployment option: --${flag}`);
  for (const flag of ["inspect", "preflight", "open-blitz-season"] as const)
    if (args[flag] !== undefined && args[flag] !== "true") throw new Error(`--${flag} does not take a value`);
  const root = resolve(import.meta.dir, "../../../..");
  if (!args.manifest && process.env.NATIVE_WORLD_MANIFEST) args.manifest = process.env.NATIVE_WORLD_MANIFEST;
  if (args["catch-up-castles"]) return runCatchUpCastles(args);
  if (args["record-blitz-roster"]) return runRecordBlitzRoster(args);
  if (args["open-blitz-season"]) return runOpenBlitzSeason(args);
  if (args.preflight) return checkReleaseLine(args);
  await runNativeDeployment(args, root);
}

async function openGameAsOwner(args: CliArgs) {
  if (!args.manifest || !args["rpc-url"] || !args["game-id"])
    throw new Error("Calling a game as the owner of Games requires --manifest, --rpc-url and --game-id");
  const address = process.env.DEPLOYER_ACCOUNT_ADDRESS;
  const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
  if (!address || !privateKey) throw new Error("Native credentials are required");
  const provider = new RpcProvider({ nodeUrl: args["rpc-url"] });
  const manifest = readShardManifest<NativeWorldManifest>(args.manifest);
  await assertProviderChain(provider, manifest, "--rpc-url");
  return {
    provider,
    owner: createMadaraAccount(provider, address, privateKey),
    games: manifest.world.address,
    gameId: Number(args["game-id"]),
  };
}

async function runCatchUpCastles(args: CliArgs) {
  const { provider, owner, games, gameId } = await openGameAsOwner(args);
  const realms = catchUpRealms(await readStructures(args["catch-up-castles"]!, gameId));
  await catchUpCastles(provider, owner, catchUpCalls(games, gameId, realms), (hash) =>
    console.error(JSON.stringify({ event: "catch_up_castles_transaction", hash })),
  );
  console.log(JSON.stringify({ event: "catch_up_castles", gameId, realms: realms.map(String) }));
}

async function runRecordBlitzRoster(args: CliArgs) {
  const players = readRoster(args["record-blitz-roster"]!.split(","));
  const { provider, owner, games, gameId } = await openGameAsOwner(args);
  const transaction = await recordBlitzRoster(provider, owner, games, gameId, players);
  console.log(JSON.stringify({ event: "blitz_roster", gameId, players: players.length, transaction }));
}

async function runOpenBlitzSeason(args: CliArgs) {
  const { provider, owner, games, gameId } = await openGameAsOwner(args);
  const transaction = await openBlitzSeason(provider, owner, games, gameId);
  console.log(JSON.stringify({ event: "blitz_season", seasonGameId: gameId, transaction }));
}

async function readStructures(heraldUrl: string, gameId: number): Promise<HeraldGameSnapshot> {
  const snapshot = await readHerald(heraldUrl, "snapshot", { id: gameId, models: ["Structure"] });
  if (Number(snapshot.game_id) !== gameId) throw new Error("Herald answered another game's snapshot");
  return snapshot;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

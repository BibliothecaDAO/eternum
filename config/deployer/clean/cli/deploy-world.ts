#!/usr/bin/env bun
import {
  completeAdminBatch,
  completeNativeAdminCommand,
  executeAdminBatch,
  executeAdminPlay,
} from "../world/native/command";
import {
  blitzSeatingOf,
  readRoster,
  recordedRoster,
  recordRoster,
  rosterCall,
  seatBlitzGame,
  SEATING_MODELS,
} from "../world/native/seat-blitz";
import type { NativeWorldManifest } from "../world/native/types";
import type { NativeCommand } from "../../../../packages/provider/src/native-command";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { RpcProvider } from "starknet";
import { readShardManifest } from "@realms-world/chain/shard-manifest";
import { assertProviderChain } from "@realms-world/chain";
import { parseArgs, type CliArgs } from "./args";
import { checkReleaseLine, runNativeDeployment } from "../world/native/cli";
import { catchUpCalls, catchUpCastles, catchUpRealms } from "../world/native/catch-up-castles";
import { createOperatorAccount } from "../shared/madara-account";
import { readHerald, type HeraldGameSnapshot } from "@bibliothecadao/eternum/game-sync";

const HERALD_WAIT_MS = 60_000;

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
    "command",
    "game-id",
    "identity",
    "launcher",
    "ledger-operator",
    "schema",
    "release",
    "release-facts",
    "catch-up-castles",
    "seat-blitz",
    "play-rpc-url",
    "players",
  ]);
  for (const flag of Object.keys(args))
    if (!supported.has(flag)) throw new Error(`Unknown deployment option: --${flag}`);
  for (const flag of ["inspect", "preflight"] as const)
    if (args[flag] !== undefined && args[flag] !== "true") throw new Error(`--${flag} does not take a value`);
  const root = resolve(import.meta.dir, "../../../..");
  if (!args.manifest && process.env.NATIVE_WORLD_MANIFEST) args.manifest = process.env.NATIVE_WORLD_MANIFEST;
  if (args.command) return runAdministrativeCommand(args);
  if (args["catch-up-castles"]) return runCatchUpCastles(args);
  if (args["seat-blitz"]) return runSeatBlitz(args);
  if (args.preflight) return checkReleaseLine(args);
  await runNativeDeployment(args, root);
}

async function runAdministrativeCommand(args: CliArgs) {
  if (!args.manifest || !args["rpc-url"] || !args["game-id"])
    throw new Error("Administrative commands require --manifest (or NATIVE_WORLD_MANIFEST), --rpc-url and --game-id");
  const accountAddress = process.env.DEPLOYER_ACCOUNT_ADDRESS;
  const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
  if (!accountAddress || !privateKey) throw new Error("Native credentials are required");
  const provider = new RpcProvider({ nodeUrl: args["rpc-url"] });
  const manifest = readShardManifest<NativeWorldManifest>(args.manifest);
  await assertProviderChain(provider, manifest, "--rpc-url");
  const result = await completeNativeAdminCommand({
    provider,
    manifest,
    gameId: Number(args["game-id"]),
    accountAddress,
    privateKey,
    command: JSON.parse(readFileSync(args.command, "utf8")) as NativeCommand,
  });
  console.log(JSON.stringify({ event: "native_admin_command", ...result }));
}

async function runCatchUpCastles(args: CliArgs) {
  if (!args.manifest || !args["rpc-url"] || !args["game-id"] || !args.identity)
    throw new Error("Catching up castles requires --manifest, --rpc-url, --game-id, --identity and the Herald URL");
  const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
  if (!privateKey) throw new Error("Native credentials are required");
  const provider = new RpcProvider({ nodeUrl: args["rpc-url"] });
  const manifest = readShardManifest<NativeWorldManifest>(args.manifest);
  await assertProviderChain(provider, manifest, "--rpc-url");
  const gameId = Number(args["game-id"]);
  const snapshot = await readStructures(args["catch-up-castles"], gameId);
  const realms = catchUpRealms(snapshot);
  const authority = JSON.parse(readFileSync(args.identity, "utf8")).operatorAccountAddress;
  await catchUpCastles(
    provider,
    createOperatorAccount(provider, authority, privateKey),
    catchUpCalls(manifest.world.address, gameId, realms),
    (hash) => console.error(JSON.stringify({ event: "catch_up_castles_transaction", hash })),
  );
  console.log(JSON.stringify({ event: "catch_up_castles", gameId, realms: realms.map(String) }));
}

async function runSeatBlitz(args: CliArgs) {
  const heraldUrl = args["seat-blitz"]!;
  if (
    !args.manifest ||
    !args["rpc-url"] ||
    !args["play-rpc-url"] ||
    !args["game-id"] ||
    !args.identity ||
    !args.players
  )
    throw new Error(
      "Seating a Blitz game requires --manifest, --rpc-url, --play-rpc-url, --game-id, --identity, --players and the Herald URL",
    );
  const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
  if (!privateKey) throw new Error("Native credentials are required");
  const players = readRoster(args.players.split(","));
  const gameId = Number(args["game-id"]);
  const manifest = readShardManifest<NativeWorldManifest>(args.manifest);
  const node = new RpcProvider({ nodeUrl: args["rpc-url"] });
  const provider = new RpcProvider({ nodeUrl: args["play-rpc-url"] });
  await assertProviderChain(node, manifest, "--rpc-url");
  await assertProviderChain(provider, manifest, "--play-rpc-url");
  const accountAddress = JSON.parse(readFileSync(args.identity, "utf8")).operatorAccountAddress as string;
  const play = { provider, manifest, gameId, accountAddress, privateKey };
  const now = async () => (await node.getBlock("latest")).timestamp;
  const seating = await seatBlitzGame(
    {
      read: async () => {
        const head = await node.getBlockNumber();
        return blitzSeatingOf(
          await readConfirmedRows(heraldUrl, gameId, head),
          await recordedRoster(node, manifest.world.address, gameId),
        );
      },
      record: () =>
        recordRoster(
          node,
          createOperatorAccount(node, accountAddress, privateKey),
          rosterCall(manifest.world.address, gameId, players),
        ),
      seatEveryPlayer: async (command) => {
        await completeAdminBatch(() => executeAdminBatch(play, command));
      },
      raise: async (command) => {
        await executeAdminPlay(play, command);
      },
      now,
      waitUntil: async (seconds) => {
        while ((await now()) < seconds) await Bun.sleep(2_000);
      },
    },
    players,
  );
  console.log(
    JSON.stringify({
      event: "blitz_seating",
      gameId,
      players: players.length,
      seated: seating.seated.length,
      sitesToRaise: seating.openSites.length,
      seatsFrom: new Date(seating.startSettlingAt * 1000).toISOString(),
    }),
  );
}

async function readConfirmedRows(heraldUrl: string, gameId: number, head: number): Promise<HeraldGameSnapshot> {
  for (const deadline = Date.now() + HERALD_WAIT_MS; Date.now() < deadline; await Bun.sleep(500)) {
    const snapshot = await readHerald(heraldUrl, "snapshot", { id: gameId, models: [...SEATING_MODELS] });
    if (snapshot.confirmed_block >= head) return snapshot;
  }
  throw new Error(`Herald did not reach block ${head}`);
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

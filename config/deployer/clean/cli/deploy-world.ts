#!/usr/bin/env bun
import { completeNativeAdminCommand } from "../world/native/command";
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
import type { HeraldGameSnapshot } from "@bibliothecadao/eternum/game-sync";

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
    "release-facts",
    "catch-up-castles",
  ]);
  for (const flag of Object.keys(args))
    if (!supported.has(flag)) throw new Error(`Unknown deployment option: --${flag}`);
  for (const flag of ["inspect", "preflight"] as const)
    if (args[flag] !== undefined && args[flag] !== "true") throw new Error(`--${flag} does not take a value`);
  const root = resolve(import.meta.dir, "../../../..");
  if (!args.manifest && process.env.NATIVE_WORLD_MANIFEST) args.manifest = process.env.NATIVE_WORLD_MANIFEST;
  if (args.command) return runAdministrativeCommand(args);
  if (args["catch-up-castles"]) return runCatchUpCastles(args);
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

async function readStructures(heraldUrl: string, gameId: number): Promise<HeraldGameSnapshot> {
  const response = await fetch(`${heraldUrl}/games/${gameId}/snapshot?models=Structure`, { redirect: "manual" });
  if (!response.ok) throw new Error(`Herald answered ${response.status} for game ${gameId}'s structures`);
  const snapshot = (await response.json()) as HeraldGameSnapshot;
  if (Number(snapshot.game_id) !== gameId) throw new Error("Herald answered another game's snapshot");
  return snapshot;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

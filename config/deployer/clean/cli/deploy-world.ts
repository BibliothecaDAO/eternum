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
  ]);
  for (const flag of Object.keys(args))
    if (!supported.has(flag)) throw new Error(`Unknown deployment option: --${flag}`);
  for (const flag of ["inspect", "preflight"] as const)
    if (args[flag] !== undefined && args[flag] !== "true") throw new Error(`--${flag} does not take a value`);
  const root = resolve(import.meta.dir, "../../../..");
  if (!args.manifest && process.env.NATIVE_WORLD_MANIFEST) args.manifest = process.env.NATIVE_WORLD_MANIFEST;
  if (args.command) return runAdministrativeCommand(args);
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

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { nodeProvider } from "../../shared/node-provider";
import { readShardManifest } from "@realms-world/chain/shard-manifest";
import { assertProviderChain } from "@realms-world/chain";
import type { CliArgs } from "../../cli/args";
import { approveBotDevice } from "@bibliothecadao/eternum";
import { createMadaraAccount } from "../../shared/madara-account";
import { LAUNCHER_LABEL, RELAY_LABEL } from "../../../../../packages/value-ledger/src/shard-accounts";
import { writeWorldOutputs } from "./write";
import { assertReleaseLine, loadNativeWorld } from "./artifacts";
import { buildNativeManifest } from "./manifest";
import { deployNativeWorld } from "./deploy";
import { inspectNativeWorld } from "./plan";
import { NATIVE_RELEASES, releaseNameOf } from "../../../../../deploy/release/native-release";
import type { NativeReleaseFacts, NativeWorldManifest, ShippedReleases } from "./types";

export function checkReleaseLine(args: CliArgs): void {
  const manifest = readShardManifest<NativeWorldManifest>(
    args.manifest ?? requiredEnvironment("NATIVE_WORLD_MANIFEST"),
  );
  const { releases } = readShippedReleases(args);
  for (const release of releases) assertReleaseLine(release, manifest.native ? manifest : undefined);
  console.log(
    JSON.stringify({ event: "native_release_line_checked", releases: releases.map(({ releaseId }) => releaseId) }),
  );
}

const readShippedReleases = (args: CliArgs): ShippedReleases =>
  JSON.parse(readFileSync(args["release-facts"] ?? "/release/release-facts.json", "utf8")) as ShippedReleases;

function readReleaseFacts(args: CliArgs): NativeReleaseFacts {
  const releaseId = Number(required(args, "release"));
  const { releases } = readShippedReleases(args);
  const release = releases.find((shipped) => shipped.releaseId === releaseId);
  if (!release)
    throw new Error(`This image ships releases ${releases.map((r) => r.releaseId).join(", ")}, not ${releaseId}`);
  return release;
}

export async function runNativeDeployment(args: CliArgs, root: string): Promise<void> {
  const manifestPath = args.manifest ?? requiredEnvironment("NATIVE_WORLD_MANIFEST");
  const seed = required(args, "seed");
  const authority = requiredEnvironment("DEPLOYER_ACCOUNT_ADDRESS");
  const provider = nodeProvider(args["rpc-url"] ?? requiredEnvironment("RPC_URL"));
  const manifest = readShardManifest<NativeWorldManifest>(manifestPath);
  await assertProviderChain(provider, manifest, "RPC_URL");
  if (!manifest.native && Object.keys(manifest).some((key) => key !== "shard"))
    throw new Error("Cannot replace a non-native deployment manifest");
  const previous = manifest.native ? manifest : undefined;
  const release = readReleaseFacts(args);
  const local = loadNativeWorld({
    artifacts:
      args.artifacts ??
      resolve(root, "contracts/l3/world-native", NATIVE_RELEASES[releaseNameOf(release.family)].artifacts),
    schemaPath: args.schema ?? resolve(root, "contracts/l3/world-native/schema/schema.json"),
    seed,
    authority,
    services: [
      { role: "set_launcher", label: LAUNCHER_LABEL, deviceKey: required(args, "launcher-key") },
      { role: "set_ledger_operator", label: RELAY_LABEL, deviceKey: required(args, "relay-key") },
    ],
    vrfPublicKey: manifest.shard.vrfPublicKey,
    l2GasBound: manifest.shard.l2GasBound,
    previous,
    release,
    authentication: {
      account_class: manifest.shard.accountClassHash,
      guardian_public_key: manifest.shard.guardianPublicKey,
    },
  });
  if (args.inspect === "true") {
    const plan = await inspectNativeWorld(local, provider);
    console.log(JSON.stringify({ event: "native_world_inspection", ...plan }, null, 2));
    if (!plan.synced) process.exitCode = 1;
    return;
  }
  const account = createMadaraAccount(provider, authority, requiredEnvironment("DEPLOYER_PRIVATE_KEY"));
  const report = await deployNativeWorld(
    local,
    account,
    (transaction) => console.error(JSON.stringify({ event: "native_world_transaction", ...transaction })),
    (label, change) => approveBotDevice(operatorIdentity(), label, local.games.address)(change),
  );
  const shard = {
    chainId: manifest.shard.chainId,
    accountClassHash: manifest.shard.accountClassHash,
    contracts: {},
    guardianPublicKey: manifest.shard.guardianPublicKey,
    vrfPublicKey: manifest.shard.vrfPublicKey,
    l2GasBound: manifest.shard.l2GasBound,
  };
  writeWorldOutputs(
    buildNativeManifest(local, report, shard),
    manifestPath,
    args["world-address-file"] ?? resolve(root, "deploy/athanor/.lab/native-world-address"),
  );
  console.log(
    JSON.stringify(
      {
        event: "native_world_deployment",
        ...report,
        classSizes: [
          local.verifier,
          local.playerAccount,
          ...local.logic,
          ...(local.migration ? [local.migration] : []),
          { name: "games", ...local.games },
        ].map((domain) => ({
          domain: domain.name,
          sierraFelts: domain.sierra.sierra_program.length,
          casmFelts: domain.casm.bytecode.length,
        })),
      },
      null,
      2,
    ),
  );
}

function operatorIdentity() {
  const operatorToken = process.env.OPERATOR_TOKEN?.trim();
  if (!operatorToken)
    throw new Error("Missing protected operator credential; run deploy/athanor/scripts/operator-command.py");
  return { url: requiredEnvironment("IDENTITY_URL"), operatorToken };
}

function required(args: CliArgs, name: string): string {
  const value = args[name];
  if (!value || value === "true") throw new Error(`Native deployment requires --${name}`);
  return value;
}

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

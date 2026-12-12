#!/usr/bin/env bun
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Account, addAddressPadding, RpcProvider } from "starknet";
import { deviceKeyOf, joinBotAccount, type RealmsAccountShard } from "@bibliothecadao/eternum";
import { launcherAccountAddress, relayAccountAddress } from "../../../packages/value-ledger/src/shard-accounts";
import { readShardManifest } from "../../../packages/chain/shard-manifest.js";
import { assertProviderChain } from "../../../packages/chain/chain-guard.js";
import type { ShardRecord } from "../../../config/deployer/clean/world/native/types";

import { declareClass, readClassArtifact } from "../../../config/deployer/clean/shared/declare";

import { createMadaraAccount } from "../../../config/deployer/clean/shared/madara-account";

const LAB_DIRECTORY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPOSITORY_ROOT = resolve(LAB_DIRECTORY, "../..");
const CONTRACT_DIRECTORY = resolve(REPOSITORY_ROOT, "contracts/l3/player-account");
const ARTIFACT_DIRECTORY = resolve(CONTRACT_DIRECTORY, "target/dev");
const OUTPUT_PATH = resolve(requiredEnvironment("GAMEPLAY_CONTRACTS_PATH"));

const RPC_URL = requiredEnvironment("RPC_URL");
const DEPLOYER_ADDRESS = requiredEnvironment("DEPLOYER_ACCOUNT_ADDRESS");
const DEPLOYER_PRIVATE_KEY = requiredEnvironment("DEPLOYER_PRIVATE_KEY");

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const PLAYER_ACCOUNT_ARTIFACT = "realms_player_account_RealmsAccount.contract_class.json";

interface GameplayDeploymentResult {
  operatorAccountAddress: string;
  playerAccountClassHash: string;
  launcherAccountAddress: string;
  ledgerOperatorAccountAddress: string;
  rpcUrl: string;
}

/** The one account class every player, bot and operator runs: the class the identity service approves devices for. */
async function declareAccountClass(account: Account, accountClassHash: string): Promise<string> {
  const artifact = readClassArtifact(
    resolve(ARTIFACT_DIRECTORY, PLAYER_ACCOUNT_ARTIFACT),
    resolve(
      ARTIFACT_DIRECTORY,
      PLAYER_ACCOUNT_ARTIFACT.replace(".contract_class.json", ".compiled_contract_class.json"),
    ),
  );
  if (BigInt(artifact.classHash) !== BigInt(accountClassHash)) {
    throw new Error(`RealmsAccount class ${artifact.classHash} differs from guardian class ${accountClassHash}`);
  }
  await declareClass(account, artifact, (transactionHash) => {
    console.error(JSON.stringify({ event: "gameplay_class_declared", classHash: artifact.classHash, transactionHash }));
  });
  return artifact.classHash;
}

function writeDeploymentResult(result: GameplayDeploymentResult): void {
  mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
  const temporaryPath = `${OUTPUT_PATH}.tmp`;
  writeFileSync(temporaryPath, `${JSON.stringify(result, null, 2)}\n`);
  renameSync(temporaryPath, OUTPUT_PATH);
}

async function deployGameplayContracts(): Promise<GameplayDeploymentResult> {
  operatorIdentity();
  const provider = new RpcProvider({ nodeUrl: RPC_URL });
  const manifest = readShardManifest<{ shard: ShardRecord }>(process.env.NATIVE_WORLD_MANIFEST);
  await assertProviderChain(provider, manifest, "RPC_URL");
  const account = createMadaraAccount(provider, DEPLOYER_ADDRESS, DEPLOYER_PRIVATE_KEY);
  const playerAccountClassHash = await declareAccountClass(account, manifest.shard.accountClassHash);
  const operatorAddress = await prepareOperator(provider, {
    chainId: await provider.getChainId(),
    accountClassHash: playerAccountClassHash,
    guardianPublicKey: manifest.shard.guardianPublicKey,
    l2GasBound: manifest.shard.l2GasBound,
  });
  const result = {
    operatorAccountAddress: addAddressPadding(operatorAddress),
    playerAccountClassHash,
    launcherAccountAddress: launcherAccountAddress(manifest.shard),
    ledgerOperatorAccountAddress: relayAccountAddress(manifest.shard),
    rpcUrl: RPC_URL,
  } satisfies GameplayDeploymentResult;
  writeDeploymentResult(result);
  return result;
}

/** The operator is the bot named by the deployer address, approved by the identity Worker's operator route. */
async function prepareOperator(provider: RpcProvider, shard: RealmsAccountShard): Promise<string> {
  const device = deviceKeyOf(DEPLOYER_PRIVATE_KEY);
  const operator = await joinBotAccount({
    provider,
    shard,
    label: DEPLOYER_ADDRESS,
    device,
    identity: operatorIdentity(),
  });
  return operator.address;
}

function operatorIdentity() {
  const operatorToken = process.env.OPERATOR_TOKEN?.trim();
  if (!operatorToken) {
    throw new Error("Missing protected operator credential; run deploy/athanor/scripts/operator-command.py");
  }
  return { url: requiredEnvironment("IDENTITY_URL"), operatorToken };
}

deployGameplayContracts()
  .then((result) => console.log(JSON.stringify(result, null, 2)))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });

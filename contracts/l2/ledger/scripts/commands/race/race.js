#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { hash } from "starknet";
import { getContractArtifactPaths, readContractArtifacts } from "../../../../../scripts-runtime/js/artifacts.js";
import { loadJsonConfigFile } from "../../../../../scripts-runtime/js/config.js";
import { loadNetworkEnvironment } from "../../../../../scripts-runtime/js/environment.js";
import {
  declareContract,
  deployContract,
  executeContractCalls,
  getProvider,
} from "../../../../../scripts-runtime/js/starknet.js";
import { ekuboLordsWeiFor } from "@realms-world/chain";
import { raceFundingCents } from "../../../../../../packages/types/src/constants/race-rewards.ts";
import { readRaceHoldings } from "../../../../../../apps/value-relay/src/race-facts.ts";
import { shardConnection } from "../../../../../../apps/value-relay/src/shard-rpc.ts";
import { readRegisteredShard } from "../../../../../../packages/value-ledger/src/official-shards.ts";
import { assertLedgerRpc } from "../ledger-rpc.js";
import { buildRacePlan } from "./race-plan.js";
import { raceSteps } from "./race-steps.js";

const commandDirectory = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(commandDirectory, "..", "..", "..", "..", "..", "..");
const ledgerPackage = path.join(repoRoot, "contracts", "l2", "ledger");

await runRaceStep();

async function runRaceStep() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      addresses: { type: "string" },
      shard: { type: "string" },
      game: { type: "string" },
      dollars: { type: "string" },
      execute: { type: "boolean", default: false },
    },
  });
  if (!["dev", "production"].includes(options.addresses)) throw new Error("--addresses is dev or production");
  loadNetworkEnvironment(
    path.join(repoRoot, "contracts", "common", ".env.mainnet"),
    "mainnet",
    path.join(repoRoot, ".env"),
  );
  await assertLedgerRpc();
  const plan = buildRacePlan({
    step: positionals[0],
    book: options.addresses,
    addresses: loadJsonConfigFile(addressBookPath(options.addresses)),
    environment: process.env,
    options,
  });
  await raceSteps(await mainnetPorts(options.addresses))[plan.step](plan, options.execute);
}

async function mainnetPorts(book) {
  return {
    provider: await getProvider(),
    account: {
      declare: (signer) =>
        declareContract({ accountAddress: signer, artifactPaths: rewardsArtifacts(), label: "RaceRewards" }),
      deploy: ({ classHash, constructorCalldata, signer }) =>
        deployContract({ accountAddress: signer, classHash, constructorCalldata, label: "RaceRewards" }),
      execute: (signer, calls) => executeContractCalls({ accountAddress: signer, calls, label: "race funding" }),
    },
    builtClassHash,
    addressBook: addressBookPath(book),
    readPoolCents: (plan) => readPoolCents(book, plan),
    quoteLords: (cents) => ekuboLordsWeiFor(cents),
    readRelayReceipt: (plan) => readRelayReceipt(book, plan),
    log,
  };
}

function builtClassHash() {
  const result = spawnSync("scarb", ["--release", "build"], { cwd: ledgerPackage, stdio: "inherit" });
  if (result.status !== 0) throw new Error(`RaceRewards build failed with exit code ${result.status}`);
  return hash.computeContractClassHash(readContractArtifacts(rewardsArtifacts()).contract);
}

function rewardsArtifacts() {
  return getContractArtifactPaths(path.join(ledgerPackage, "target", "release"), "game_ledger", "RaceRewards");
}

async function readPoolCents(book, plan) {
  const shard = await readRegisteredShard({ shard: () => readDirectoryShard(book) }, plan.shard);
  const holdings = await readRaceHoldings(shardConnection(shard), shard.url, plan.game);
  return holdings ? raceFundingCents(holdings.members, plan.poolCents) : null;
}

async function readDirectoryShard(book) {
  const response = await fetch(new URL("/api/directory", gameOrigin(book)), { redirect: "manual" });
  if (!response.ok) throw new Error(`The directory answered ${response.status}`);
  return (await response.json()).shard;
}

async function readRelayReceipt(book, plan) {
  const url = new URL("/api/value/race-receipt", gameOrigin(book));
  url.search = new URLSearchParams({ chainId: plan.shard, gameId: String(plan.game) }).toString();
  const response = await fetch(url, { redirect: "manual" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`The relay answered ${response.status} for the race receipt`);
  return response.json();
}

function gameOrigin(book) {
  return loadJsonConfigFile(path.join(repoRoot, "deploy", "first", "environments.json"))[book].origin;
}

function addressBookPath(book) {
  return path.join(repoRoot, "contracts", "common", "addresses", `${book}.json`);
}

function log(event, fields) {
  console.info(JSON.stringify({ event, ...fields }, (_, value) => (typeof value === "bigint" ? `${value}` : value)));
}

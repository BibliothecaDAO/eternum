import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { hash, RpcProvider, shortString, type CompiledSierra, type CompiledSierraCasm } from "starknet";
import { createMadaraAccount } from "../../../config/deployer/clean/shared/madara-account";
import { waitForSuccess } from "../../../config/deployer/clean/shared/declare";

const ROOT = resolve(import.meta.dir, "../../..");
const CHAIN = "NODE_TEST";
const DOCKER = Bun.spawnSync(["docker", "info"]).exitCode === 0 ? ["docker"] : ["sudo", "-n", "docker"];

function pinnedNodeImage(): string {
  const compose = readFileSync(join(ROOT, "deploy/shard/compose.yml"), "utf8");
  return compose.match(/^x-madara-image: &madara-image (\S+)$/m)![1]!;
}

function run(command: string[], environment: Record<string, string> = {}): string {
  const result = Bun.spawnSync(command, { cwd: ROOT, env: { ...process.env, ...environment }, stderr: "pipe" });
  if (result.exitCode !== 0) throw new Error(`${command.join(" ")} failed: ${result.stderr.toString()}`);
  return result.stdout.toString().trim();
}

function ownCores(): string {
  return readFileSync("/proc/self/status", "utf8").match(/^Cpus_allowed_list:\s*(\S+)$/m)![1]!;
}

function hostAccount(directory: string): { address: string; key: string } {
  run(["bun", "deploy/athanor/scripts/host-accounts.ts", "initialize", directory]);
  const keys = JSON.parse(readFileSync(join(directory, "host-keys.json"), "utf8"));
  writeFileSync(
    join(directory, "native-world.json"),
    JSON.stringify({ shard: { chainId: shortString.encodeShortString(CHAIN) } }),
  );
  return { address: keys.deployerAddress, key: keys.deployerPrivateKey };
}

function writeChainConfig(directory: string, deployer: string) {
  const render = `import sys; from pathlib import Path; sys.path.insert(0, "deploy/athanor/scripts"); import shard
shard.write_chain_config({"chain_config": "deploy/athanor/chain-config.yaml", "block_time": "1s", "chain_id": "${CHAIN}"}, Path(sys.argv[1]), sys.argv[2])`;
  run(["python3", "-c", render, directory, deployer]);
}

function startNode(config: string, name: string): string {
  run([
    ...DOCKER,
    "run",
    "-d",
    "--rm",
    "--name",
    name,
    `--cpuset-cpus=${ownCores()}`,
    "-p",
    "127.0.0.1::9944",
    "-v",
    `${config}:/config:ro`,
    pinnedNodeImage(),
    "--devnet",
    "--devnet-contracts=0",
    "--base-path=/data",
    "--chain-config-path=/config/chain-config.yaml",
    "--rpc-external",
    "--rpc-port=9944",
    "--no-charge-fee",
    "--l1-sync-disabled",
  ]);
  return `http://${run([...DOCKER, "port", name, "9944/tcp"]).split("\n")[0]}/rpc/v0_10_2`;
}

function awaitAnswer(nodeUrl: string) {
  const retries = ["--retry", "120", "--retry-delay", "1", "--retry-all-errors"];
  const question = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "starknet_blockNumber", params: [] });
  run(["curl", "-sSf", ...retries, "-H", "content-type: application/json", "-d", question, nodeUrl]);
}

async function declareFrom(
  provider: RpcProvider,
  account: { address: string; key: string },
  sierra: CompiledSierra,
  casm: CompiledSierraCasm,
) {
  const sender = createMadaraAccount(provider, account.address, account.key);
  const declared = await sender.declare(
    {
      contract: sierra,
      classHash: hash.computeContractClassHash(sierra),
      compiledClassHash: hash.computeCompiledClassHashBlake(casm),
    },
    { tip: 0 },
  );
  await waitForSuccess(provider, declared.transaction_hash);
}

test("the pinned node, with our chain config, takes a declare from the deployer alone", async () => {
  const work = mkdtempSync(join(tmpdir(), "pinned-node-"));
  const name = `pinned-node-${process.pid}`;
  const [deployerDirectory, otherDirectory, config] = ["deployer", "other", "config"].map((part) => join(work, part));
  try {
    for (const directory of [deployerDirectory!, otherDirectory!, config!]) mkdirSync(directory);
    const deployer = hostAccount(deployerDirectory!);
    const other = hostAccount(otherDirectory!);
    writeChainConfig(config!, deployer.address);
    const nodeUrl = startNode(config!, name);
    const provider = new RpcProvider({ nodeUrl });
    awaitAnswer(nodeUrl);
    for (const directory of [deployerDirectory!, otherDirectory!])
      run(["bun", "deploy/athanor/scripts/host-accounts.ts", "deploy", directory], {
        RPC_URL: nodeUrl,
        NATIVE_WORLD_MANIFEST: join(directory, "native-world.json"),
      });
    const accountClass = await provider.getClassHashAt(deployer.address);
    const sierra = { ...(await provider.getClassByHash(accountClass)), abi: "[]" } as unknown as CompiledSierra;
    const casm = (await provider.getCompiledCasm(accountClass)) as unknown as CompiledSierraCasm;
    const newClass = hash.computeContractClassHash(sierra);
    expect(BigInt(newClass)).not.toBe(BigInt(accountClass));
    await expect(declareFrom(provider, other, sierra, casm)).rejects.toThrow("DECLARE sender is not in the allowlist");
    await declareFrom(provider, deployer, sierra, casm);
    expect(await provider.getClassByHash(newClass)).toBeDefined();
  } finally {
    Bun.spawnSync([...DOCKER, "rm", "--force", "--volumes", name]);
    rmSync(work, { recursive: true, force: true });
  }
}, 600_000);

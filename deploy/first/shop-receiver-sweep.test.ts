import { afterEach, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Call } from "starknet";
import { MAINNET_TOKENS } from "../../packages/chain/src/tokens";
import { accountIdentity } from "./chain";
import { addressBook, environments } from "./settings";
import { main, type SweepChainOf } from "./shop-receiver-sweep";

const RECEIVER_KEY = "0x5ee9";
const RECEIVER = accountIdentity(RECEIVER_KEY).address;
const PRODUCTION_RECEIVER = addressBook(environments.production).shopReceiver!;
const temporary: string[] = [];
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

const privateDirectory = (environment = "dev", keys: Record<string, string> = { shopReceiver: RECEIVER_KEY }) => {
  const base = mkdtempSync(join(tmpdir(), "shop-receiver-sweep-"));
  temporary.push(base);
  const directory = join(base, "private");
  mkdirSync(directory, { mode: 0o700 });
  const files = {
    "deployment.json": { environment },
    "keys.json": keys,
    "inputs.json": { rpc: "https://starknet-mainnet.test/key", avnuPaymasterApiKey: "avnu-key" },
  };
  for (const [name, value] of Object.entries(files))
    writeFileSync(join(directory, name), JSON.stringify(value), { mode: 0o600 });
  chmodSync(directory, 0o700);
  return directory;
};

const mainnet = (usdc: bigint) => {
  const chain = { usdc, sent: [] as Call[][], asked: [] as { key: string; address: string }[] };
  const chainOf: SweepChainOf = (_inputs, key, address) => {
    chain.asked.push({ key, address });
    return {
      readUsdc: async (account) => (account === RECEIVER ? chain.usdc : 0n),
      send: async (calls) => {
        chain.sent.push(calls);
        chain.usdc = 0n;
        return "0xsweep";
      },
    };
  };
  return { chain, chainOf };
};

const run = async (args: string[], chainOf: SweepChainOf, production?: { shopReceiver?: string }) => {
  const lines: string[] = [];
  await main(args, (line) => lines.push(line), chainOf, production);
  return lines;
};

test("sends the dev receiver's whole USDC balance to the production shop receiver only with --apply, and nothing on a second run", async () => {
  const directory = privateDirectory();
  const { chain, chainOf } = mainnet(15_000_000n);

  expect(await run([directory], chainOf)).toEqual([
    `The dev shop receiver ${RECEIVER} holds 15.000000 USDC for the production shop receiver ${PRODUCTION_RECEIVER}, which converts it to LORDS.`,
    "Run again with --apply to send it, the fee sponsored by AVNU.",
  ]);
  expect(chain.sent).toEqual([]);

  expect(await run([directory, "--apply"], chainOf)).toContain(
    "Sent 15.000000 USDC to the production shop receiver in 0xsweep.",
  );
  expect(chain.sent).toEqual([
    [
      {
        contractAddress: MAINNET_TOKENS.usdc.address,
        entrypoint: "transfer",
        calldata: [PRODUCTION_RECEIVER, "15000000", "0"],
      },
    ],
  ]);
  expect(chain.asked.at(-1)).toEqual({ key: RECEIVER_KEY, address: RECEIVER });

  expect(await run([directory, "--apply"], chainOf)).toEqual([
    `The dev shop receiver ${RECEIVER} holds no USDC: nothing to sweep.`,
  ]);
  expect(chain.sent).toHaveLength(1);
});

test("refuses a production directory, a dev directory with no receiving key, and unknown arguments, sending nothing", async () => {
  const { chain, chainOf } = mainnet(15_000_000n);
  await expect(run([privateDirectory("production"), "--apply"], chainOf)).rejects.toThrow(
    "Give the dev private directory",
  );
  await expect(run([privateDirectory("dev", {}), "--apply"], chainOf)).rejects.toThrow("run shop-receiver for dev");
  await expect(run([privateDirectory(), "--now"], chainOf)).rejects.toThrow("Usage: pnpm run shop-receiver-sweep");
  await expect(run([privateDirectory(), "--apply"], chainOf, {})).rejects.toThrow(
    "production.json names no shopReceiver",
  );
  expect(chain.sent).toEqual([]);
});

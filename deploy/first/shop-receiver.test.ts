import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RpcProvider } from "starknet";
import * as chain from "./chain";
import { PrivateStore } from "./private-store";
import { runSteps } from "./run";
import { environments, root, WEI } from "./settings";
import { shopReceiverSteps, type ShopReceiverContext } from "./shop-receiver";

const temporary: string[] = [];
afterEach(() => {
  mock.restore();
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

const SETUP_KEYS = { deployer: "0x1", relay: "0x2", monitor: "0x3", launcher: "0x4", shardRelay: "0x5" };

function mainnet(state: { funded: bigint; deployedKey: string | null }) {
  return {
    getChainId: async () => "0x534e5f4d41494e",
    getClassHashAt: async () => {
      if (!state.deployedKey) throw Object.assign(new Error("Contract not found"), { code: 20 });
      return (await import("./settings")).ACCOUNT_CLASS;
    },
    callContract: async ({ entrypoint }: { entrypoint: string }) =>
      entrypoint === "balance_of"
        ? [`0x${state.funded.toString(16)}`, "0x0"]
        : [chain.accountIdentity(state.deployedKey!).publicKey],
  } as unknown as RpcProvider;
}

function shopReceiver() {
  const directory = mkdtempSync(join(tmpdir(), "shop-receiver-"));
  temporary.push(directory);
  const store = new PrivateStore(join(directory, "private"), root, true);
  store.write("keys.json", SETUP_KEYS);
  const state = { funded: 0n, deployedKey: null as string | null };
  const lines: string[] = [];
  const installed: Record<string, string>[] = [];
  const books: Record<string, string>[] = [{ treasury: "0x7" }];
  const deploys = spyOn(chain, "deployAccount").mockImplementation(async (_provider, _account, key) => {
    state.deployedKey = key;
  });
  const context: ShopReceiverContext = {
    target: environments.dev,
    store,
    provider: mainnet(state),
    platform: {
      secretsPresent: async (_worker, desired) =>
        installed.some((secrets) => JSON.stringify(secrets) === JSON.stringify(desired)),
      installSecrets: async (_worker, desired) => {
        installed.push(desired);
      },
    },
    book: { read: () => books.at(-1)!, write: (book) => books.push(book) },
    output: (line) => lines.push(line),
  };
  const run = (apply = true) => runSteps(shopReceiverSteps(context), apply, context.output);
  return { store, state, lines, installed, books, deploys, run };
}

test("makes the shop key once, asks to fund its address, then deploys it, names it in the address book and installs it as the identity Worker's secret, never printing the key", async () => {
  const { store, state, lines, installed, books, deploys, run } = shopReceiver();
  expect(await run(false)).toBe(true);
  expect(store.read<chain.Keys>("keys.json")).toEqual(SETUP_KEYS);

  expect(await run()).toBe(false);
  const key = store.read<chain.Keys>("keys.json")!.shopReceiver!;
  const address = chain.accountIdentity(key).address;
  expect(store.read<chain.Keys>("keys.json")).toEqual({ ...SETUP_KEYS, shopReceiver: key });
  expect(statSync(join(store.directory, "keys.json")).mode & 0o777).toBe(0o600);
  expect(lines).toContain(`Fund this address with about 5 STRK, then run the same command again: ${address}`);
  expect(deploys).not.toHaveBeenCalled();

  state.funded = 5n * WEI;
  expect(await run()).toBe(true);
  expect(deploys).toHaveBeenCalledTimes(1);
  expect(books.at(-1)).toEqual({ treasury: "0x7", shopReceiver: address });
  expect(installed).toEqual([{ SHOP_RECEIVER_KEY: key }]);

  expect(await run()).toBe(true);
  expect(store.read<chain.Keys>("keys.json")!.shopReceiver).toBe(key);
  expect(deploys).toHaveBeenCalledTimes(1);
  expect(books).toHaveLength(2);
  expect(installed).toHaveLength(1);
  expect(lines.filter((line) => line.includes(key.slice(2)))).toEqual([]);
});

test("refuses an address book that names another shop receiver", async () => {
  const { state, books, run } = shopReceiver();
  state.funded = 5n * WEI;
  books.push({ treasury: "0x7", shopReceiver: "0x5e1" });
  await expect(run()).rejects.toThrow("The address book names another shop receiver");
});

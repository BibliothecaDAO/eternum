import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as chain from "./chain";
import { PrivateStore } from "./private-store";
import { runSteps } from "./run";
import { environments, root } from "./settings";
import { main, shopReceiverSteps, type ShopReceiverContext } from "./shop-receiver";

const temporary: string[] = [];
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

const SETUP_KEYS = { deployer: "0x1", relay: "0x2", monitor: "0x3", launcher: "0x4", shardRelay: "0x5" };

function shopReceiver() {
  const directory = mkdtempSync(join(tmpdir(), "shop-receiver-"));
  temporary.push(directory);
  const store = new PrivateStore(join(directory, "private"), root, true);
  store.write("keys.json", SETUP_KEYS);
  const lines: string[] = [];
  const installed: Record<string, string>[] = [];
  const books: Record<string, string>[] = [{ treasury: "0x7" }];
  const context: ShopReceiverContext = {
    target: environments.production,
    store,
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
  return { store, lines, installed, books, run };
}

test("makes the shop key once, names its account in the address book and installs it as the identity Worker's secret, never printing the key and sending nothing: the account is deployed by its first sponsored send", async () => {
  const { store, lines, installed, books, run } = shopReceiver();
  expect(await run(false)).toBe(true);
  expect(store.read<chain.Keys>("keys.json")).toEqual(SETUP_KEYS);

  expect(await run()).toBe(true);
  const key = store.read<chain.Keys>("keys.json")!.shopReceiver!;
  const address = chain.accountIdentity(key).address;
  expect(store.read<chain.Keys>("keys.json")).toEqual({ ...SETUP_KEYS, shopReceiver: key });
  expect(statSync(join(store.directory, "keys.json")).mode & 0o777).toBe(0o600);
  expect(books.at(-1)).toEqual({ treasury: "0x7", shopReceiver: address });
  expect(installed).toEqual([{ SHOP_RECEIVER_KEY: key }]);

  expect(await run()).toBe(true);
  expect(store.read<chain.Keys>("keys.json")!.shopReceiver).toBe(key);
  expect(books).toHaveLength(2);
  expect(installed).toHaveLength(1);
  expect(lines.filter((line) => line.includes(key.slice(2)))).toEqual([]);
});

test("makes a receiver for production alone, the one shop receiver dev pays too", async () => {
  await expect(main(["dev", "/absolute/private", "--apply"])).rejects.toThrow(
    "Usage: pnpm run shop-receiver production /absolute/private-directory [--apply]",
  );
});

test("refuses an address book that names another shop receiver", async () => {
  const { books, run } = shopReceiver();
  books.push({ treasury: "0x7", shopReceiver: "0x5e1" });
  await expect(run()).rejects.toThrow("The address book names another shop receiver");
});

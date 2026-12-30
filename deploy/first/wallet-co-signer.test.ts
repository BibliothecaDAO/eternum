import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accountIdentity } from "./chain";
import { WALLET_REPLACEMENT_KEY, type Secrets } from "./platform";
import { PrivateStore } from "./private-store";
import { runSteps } from "./run";
import { root } from "./settings";
import { parseArguments, walletCoSignerSteps } from "./wallet-co-signer";

let directory: string;
let store: PrivateStore;
let workerKey: string | undefined;
let installs: number;
let lines: string[];

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "wallet-co-signer-"));
  store = new PrivateStore(join(directory, "private"), root, true);
  workerKey = undefined;
  installs = 0;
  lines = [];
  store.write("secrets.json", { operator: "token", guardian: "0x9" });
});
afterEach(() => rmSync(directory, { recursive: true }));

const saved = () => store.read<Secrets>("secrets.json")!;

const run = ({ apply = true, workerRefuses = false } = {}) =>
  runSteps(
    walletCoSignerSteps({
      store,
      platform: {
        secretNames: async () => ["GUARDIAN_PRIVATE_KEY", ...(workerKey ? [WALLET_REPLACEMENT_KEY] : [])],
        secretsPresent: async () => workerKey !== undefined,
        installSecrets: async (worker, desired) => {
          expect([worker.id, Object.keys(desired)]).toEqual(["guardian", [WALLET_REPLACEMENT_KEY]]);
          if (workerRefuses) throw new Error("Worker unavailable");
          workerKey = desired[WALLET_REPLACEMENT_KEY];
          installs += 1;
        },
      },
    }),
    apply,
    (line) => lines.push(line),
  );

test("one newer key is made, saved beside the first and given to the Worker once, never printed", async () => {
  expect(await run()).toBe(true);
  const key = saved().walletReplacement!;
  expect(saved()).toEqual({ operator: "token", guardian: "0x9", walletReplacement: key } as Secrets);
  expect(workerKey).toBe(key);
  expect(await run()).toBe(true);
  expect([saved().walletReplacement, workerKey, installs]).toEqual([key, key, 1]);
  expect(lines.join("\n")).toContain(accountIdentity(key).publicKey);
  expect(lines.join("\n")).not.toContain(key.slice(2));
});

test("a run stopped before the Worker had the key is finished by the same command", async () => {
  await expect(run({ workerRefuses: true })).rejects.toThrow("Worker unavailable");
  const key = saved().walletReplacement!;
  expect(await run()).toBe(true);
  expect([saved().walletReplacement, workerKey, installs]).toEqual([key, key, 1]);
});

test("nothing changes without --apply, nor when the Worker's newer key was made in another directory", async () => {
  await run({ apply: false });
  expect([saved().walletReplacement, workerKey]).toEqual([undefined, undefined]);
  workerKey = "0x77";
  await expect(run()).rejects.toThrow("use the private directory it was made in");
  expect([saved().walletReplacement, workerKey]).toEqual([undefined, "0x77"]);
});

test("the command takes an environment and a directory", () => {
  expect(parseArguments(["dev", "/private", "--apply"])).toEqual({
    environment: "dev",
    directory: "/private",
    apply: true,
  });
  for (const args of [["dev"], ["dev", "/private", "0xab"], ["test", "/private"]])
    expect(() => parseArguments(args)).toThrow();
});

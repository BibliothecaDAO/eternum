import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accountIdentity } from "./chain";
import { deviceGuardianSteps, parseArguments, readListedChain } from "./device-guardian";
import type { Secrets } from "./platform";
import { PrivateStore } from "./private-store";
import { runSteps } from "./run";
import { environments, root } from "./settings";

const PERMANENT = "0x5245414c4d535f444556";
const SEASON_ONE = "0x534e5f31";
const LEAKED = "0x123";
const LEAKED_PUBLIC_KEY = accountIdentity(LEAKED).publicKey;

let directory: string;
let store: PrivateStore;
let workerKey: string | undefined;
let installs: number;
let lines: string[];
const network = globalThis.fetch;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "device-guardian-"));
  store = new PrivateStore(join(directory, "private"), root, true);
  workerKey = LEAKED;
  installs = 0;
  lines = [];
  save({ guardian: "0x9", deviceGuardian: LEAKED });
});
afterEach(() => {
  globalThis.fetch = network;
  rmSync(directory, { recursive: true });
});

const save = (secrets: Partial<Secrets>) => store.write("secrets.json", { operator: "token", ...secrets });
const saved = () => store.read<Secrets>("secrets.json")!;

const run = ({
  replaced,
  listed = PERMANENT,
  apply = true,
  workerRefuses = false,
}: { replaced?: string; listed?: string | null; apply?: boolean; workerRefuses?: boolean } = {}) =>
  runSteps(
    deviceGuardianSteps({
      store,
      replaced,
      listedChain: async () => listed,
      platform: {
        secretsPresent: async (_worker, desired) => desired.DEVICE_GUARDIAN_PRIVATE_KEY === workerKey,
        installSecrets: async (worker, desired) => {
          expect([worker.id, Object.keys(desired)]).toEqual(["guardian", ["DEVICE_GUARDIAN_PRIVATE_KEY"]]);
          if (workerRefuses) throw new Error("Worker unavailable");
          workerKey = desired.DEVICE_GUARDIAN_PRIVATE_KEY;
          installs += 1;
        },
      },
    }),
    apply,
    (line) => lines.push(line),
  );

test("a named key gives way to a new one, saved and given to the Worker once, and the old one is kept", async () => {
  expect(await run({ replaced: LEAKED_PUBLIC_KEY })).toBe(true);
  const { deviceGuardian } = saved();
  expect(deviceGuardian).not.toBe(LEAKED);
  expect(workerKey).toBe(deviceGuardian);
  expect(saved()).toEqual({ operator: "token", guardian: "0x9", deviceGuardian } as Secrets);
  const kept = `device-guardian-${BigInt(LEAKED_PUBLIC_KEY).toString(16)}.json`;
  expect(store.read<Partial<Secrets>>(kept)).toEqual({ deviceGuardian: LEAKED });
  expect(statSync(join(store.directory, kept)).mode & 0o777).toBe(0o600);

  expect(await run({ replaced: LEAKED_PUBLIC_KEY })).toBe(true);
  expect(saved().deviceGuardian).toBe(deviceGuardian);
  expect(installs).toBe(1);
  expect(lines.join("\n")).toContain(accountIdentity(deviceGuardian!).publicKey);
  expect(lines.join("\n")).not.toContain(deviceGuardian!.slice(2));
});

test.each([
  ["the leaked key", LEAKED],
  ["no key", undefined],
])(
  "with %s saved, a run stopped before the Worker had the new one is finished by the same command",
  async (_saved, before) => {
    save({ guardian: "0x9", deviceGuardian: before });
    await expect(run({ replaced: LEAKED_PUBLIC_KEY, workerRefuses: true })).rejects.toThrow("Worker unavailable");
    const { deviceGuardian } = saved();
    expect(await run({ replaced: LEAKED_PUBLIC_KEY })).toBe(true);
    expect(await run({ replaced: LEAKED_PUBLIC_KEY })).toBe(true);
    expect([saved().deviceGuardian, workerKey, installs]).toEqual([deviceGuardian, deviceGuardian, 1]);
  },
);

test("without a key to replace, the first run makes one and later runs keep it", async () => {
  save({ guardian: "0x9" });
  expect(await run({ listed: null })).toBe(true);
  const { deviceGuardian } = saved();
  expect(workerKey).toBe(deviceGuardian);
  expect(await run()).toBe(true);
  expect(saved().deviceGuardian).toBe(deviceGuardian);
});

test("nothing changes without --apply, for another key than the saved one, or while Season 1's chain is listed", async () => {
  await run({ replaced: LEAKED_PUBLIC_KEY, apply: false });
  await expect(run({ replaced: "0x5" })).rejects.toThrow(`holds the key ${LEAKED_PUBLIC_KEY}, not the one to replace`);
  await expect(run({ replaced: LEAKED_PUBLIC_KEY, listed: SEASON_ONE })).rejects.toThrow(
    "whose player addresses are made from this key",
  );
  expect([saved().deviceGuardian, workerKey, installs]).toEqual([LEAKED, LEAKED, 0]);
});

test("the listed chain is the directory's; a directory that does not say stops the command", async () => {
  const answer = (body: object, status = 200) => {
    globalThis.fetch = (async () => Response.json(body, { status })) as unknown as typeof fetch;
    return readListedChain(environments.production);
  };
  expect(await answer({ shard: { chainId: SEASON_ONE, games: [] } })).toBe(SEASON_ONE);
  expect(await answer({ shard: null })).toBeNull();
  await expect(answer({ shards: [] })).rejects.toThrow("does not say which chain");
  await expect(answer({ error: "too_many_requests" }, 429)).rejects.toThrow("does not say which chain");
});

test("the command takes an environment, a directory and at most one public key", () => {
  expect(parseArguments(["production", "/private", "0xab", "--apply"])).toEqual({
    environment: "production",
    directory: "/private",
    replaced: "0xab",
    apply: true,
  });
  expect(parseArguments(["dev", "/private"])).toMatchObject({ replaced: undefined, apply: false });
  for (const args of [["dev"], ["dev", "/private", "key"], ["dev", "/private", "0xab", "0xcd"], ["test", "/private"]])
    expect(() => parseArguments(args)).toThrow();
});

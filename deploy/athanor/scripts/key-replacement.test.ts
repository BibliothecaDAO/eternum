import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createShardVrfKey, readShardVrfPoint, type VrfPoint } from "../vrf/key-file";
import { replaceKey, type KeyRole } from "./key-replacement";

const LEAKED_GUARDIAN = "0xbad";
const NEXT_GUARDIAN = "0x600d";
const L2_GAS_BOUND = "0x1234";

let directory: string;
let leakedPoint: VrfPoint;
let chain: { guardian: string; randomness: VrfPoint };
let sent: { entrypoint: string; calldata: string[] }[];
let reported: object[];

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "replace-key-"));
  leakedPoint = createShardVrfKey(directory);
  chain = { guardian: LEAKED_GUARDIAN, randomness: leakedPoint };
  sent = [];
  reported = [];
  write("host-accounts.json", { deployer: { address: "0x1" }, vrfPublicKey: leakedPoint });
  write("native-world.json", {
    shard: { chainId: "0x2", guardianPublicKey: LEAKED_GUARDIAN, vrfPublicKey: leakedPoint, l2GasBound: L2_GAS_BOUND },
    world: { address: "0x3" },
  });
});
afterEach(() => rmSync(directory, { recursive: true }));

const write = (name: string, value: object) => writeFileSync(join(directory, name), JSON.stringify(value));
const read = (name: string) => JSON.parse(readFileSync(join(directory, name), "utf8"));

const replace = (
  role: KeyRole,
  leaked?: string,
  { publishedGuardian = NEXT_GUARDIAN, stopsAfterSending = false } = {},
) =>
  replaceKey(role, leaked, {
    directory,
    publishedGuardian,
    report: (event) => reported.push(event),
    games: {
      guardian: async () => chain.guardian,
      randomness: async () => chain.randomness,
      replace: async (entrypoint, calldata) => {
        sent.push({ entrypoint, calldata });
        if (entrypoint === "set_guardian") chain.guardian = calldata[0]!;
        else chain.randomness = { x: calldata[0]!, y: calldata[1]! };
        if (stopsAfterSending) throw new Error("connection lost");
        return "0x7a";
      },
    },
  });

test("without the leaked key it reports the key in use and changes nothing", async () => {
  await replace("randomness");
  await replace("guardian");
  expect(sent).toEqual([]);
  expect(readShardVrfPoint(directory)).toEqual(leakedPoint);
  expect(existsSync(join(directory, "vrf-key.next.json"))).toBe(false);
  expect(reported).toEqual([
    { event: "key_in_use", role: "randomness", publicKey: leakedPoint.x, publishedGuardian: NEXT_GUARDIAN },
    { event: "key_in_use", role: "guardian", publicKey: LEAKED_GUARDIAN, publishedGuardian: NEXT_GUARDIAN },
  ]);
});

test("a leaked randomness key gives way to a new one in Games, the key file and both records", async () => {
  await replace("randomness", leakedPoint.x);
  const next = readShardVrfPoint(directory);
  expect(next).not.toEqual(leakedPoint);
  expect(sent).toEqual([{ entrypoint: "set_randomness", calldata: [next.x, next.y, L2_GAS_BOUND] }]);
  expect(read("host-accounts.json")).toEqual({ deployer: { address: "0x1" }, vrfPublicKey: next });
  expect(read("native-world.json")).toEqual({
    shard: { chainId: "0x2", guardianPublicKey: LEAKED_GUARDIAN, vrfPublicKey: next, l2GasBound: L2_GAS_BOUND },
    world: { address: "0x3" },
  });
});

test("a run stopped after its transaction is finished by the same command, which then sends nothing more", async () => {
  await expect(replace("randomness", leakedPoint.x, { stopsAfterSending: true })).rejects.toThrow("connection lost");
  expect(readShardVrfPoint(directory)).toEqual(leakedPoint);
  await replace("randomness", leakedPoint.x);
  await replace("randomness", leakedPoint.x);
  expect(sent).toHaveLength(1);
  expect(readShardVrfPoint(directory)).toEqual(chain.randomness);
  expect(read("native-world.json").shard.vrfPublicKey).toEqual(chain.randomness);
});

test("a randomness key the shard does not hold is never recorded", async () => {
  chain.randomness = { x: "0x5", y: "0x6" };
  await expect(replace("randomness", leakedPoint.x)).rejects.toThrow("does not hold");
  expect(read("native-world.json").shard.vrfPublicKey).toEqual(leakedPoint);
});

test("a leaked guardian gives way to the one the identity service publishes, once", async () => {
  await replace("guardian", LEAKED_GUARDIAN);
  await replace("guardian", LEAKED_GUARDIAN);
  expect(sent).toEqual([{ entrypoint: "set_guardian", calldata: [NEXT_GUARDIAN] }]);
  expect(read("native-world.json").shard.guardianPublicKey).toBe(NEXT_GUARDIAN);
  expect(readShardVrfPoint(directory)).toEqual(leakedPoint);
});

test("Games keeps the leaked guardian while the identity service still publishes it", async () => {
  await expect(replace("guardian", LEAKED_GUARDIAN, { publishedGuardian: LEAKED_GUARDIAN })).rejects.toThrow(
    "replace its secret first",
  );
  expect(sent).toEqual([]);
});

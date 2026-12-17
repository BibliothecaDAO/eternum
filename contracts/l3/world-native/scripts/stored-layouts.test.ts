import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  checkEveryChain,
  requireRecorded,
  schemasRunOnEveryChain,
  writeLayout,
  writeRegistered,
  type Layouts,
} from "./stored-layouts";
import { lastRegisteredRelease, REGISTERED, SCHEMAS_RUN } from "../../../../deploy/release/native-release";

const ACCOUNT = { devices: "Map<felt252, bool>" };
const FIRST: Layouts = { Games: { owner: "ContractAddress", troops: "u64" }, "A player's account": ACCOUNT };
const GROWN: Layouts = { ...FIRST, Games: { ...FIRST.Games, armies: "u32" } };
const RETYPED: Layouts = { ...FIRST, Games: { ...FIRST.Games, troops: "u128" } };
const LOST_DEVICES: Layouts = { ...FIRST, "A player's account": {} };
const UNRECORDED = "The storage recorded for REALMS_DEV is not the storage this commit ships";

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "stored-layouts-"));
});
afterEach(() => rmSync(directory, { recursive: true }));

const recorded = () => JSON.parse(readFileSync(join(directory, "REALMS_DEV.json"), "utf8"));

test("a permanent chain deploys only the storage its file records", () => {
  expect(() => requireRecorded("REALMS_DEV", { shipped: FIRST, directory })).toThrow(UNRECORDED);
  writeLayout("REALMS_DEV", { shipped: FIRST, directory });
  expect(recorded()).toEqual(FIRST);
  requireRecorded("REALMS_DEV", { shipped: FIRST, directory });

  expect(() => requireRecorded("REALMS_DEV", { shipped: GROWN, directory })).toThrow(UNRECORDED);
  writeLayout("REALMS_DEV", { shipped: GROWN, directory });
  expect(recorded()).toEqual(GROWN);
  requireRecorded("REALMS_DEV", { shipped: GROWN, directory });
});

test("code that adds storage passes the gate only once every chain's file records it", () => {
  writeLayout("REALMS", { shipped: FIRST, directory });
  writeLayout("REALMS_DEV", { shipped: FIRST, directory });
  expect(checkEveryChain({ shipped: FIRST, directory }).sort()).toEqual(["REALMS", "REALMS_DEV"]);

  writeLayout("REALMS", { shipped: GROWN, directory });
  expect(() => checkEveryChain({ shipped: GROWN, directory })).toThrow(UNRECORDED);
  writeLayout("REALMS_DEV", { shipped: GROWN, directory });
  expect(checkEveryChain({ shipped: GROWN, directory }).sort()).toEqual(["REALMS", "REALMS_DEV"]);
});

test("code that loses or changes recorded storage is refused by the gate, the deploy and the command", () => {
  writeLayout("REALMS_DEV", { shipped: FIRST, directory });
  for (const [shipped, refusal] of [
    [RETYPED, "REALMS_DEV holds storage this code no longer reads:\n- Games: storage troops changed: was u64, is u128"],
    [
      LOST_DEVICES,
      "REALMS_DEV holds storage this code no longer reads:\n- A player's account: storage devices removed",
    ],
  ] as const) {
    expect(() => checkEveryChain({ shipped, directory })).toThrow(refusal);
    expect(() => requireRecorded("REALMS_DEV", { shipped, directory })).toThrow(refusal);
    expect(() => writeLayout("REALMS_DEV", { shipped, directory })).toThrow(refusal);
  }
  expect(recorded()).toEqual(FIRST);
});

test("the order of a file's lines decides nothing", () => {
  const { owner, troops } = FIRST.Games;
  writeFileSync(join(directory, "REALMS_DEV.json"), JSON.stringify({ ...FIRST, Games: { troops, owner } }));
  requireRecorded("REALMS_DEV", { shipped: FIRST, directory });
});

test("a chain that is made again has no file, and its deploy asks for none", () => {
  requireRecorded("TEST", { shipped: FIRST, directory });
  expect(() => writeLayout("TEST", { shipped: FIRST, directory })).toThrow("TEST is not a permanent chain");
});

test("a chain's file records the last release it registered, which its storage records keep and the line reads", () => {
  expect(() => writeRegistered("REALMS_DEV", 49, { directory, schema: "0xa" })).toThrow(
    "REALMS_DEV records no storage yet",
  );
  writeLayout("REALMS_DEV", { shipped: FIRST, directory });
  writeRegistered("REALMS_DEV", 49, { directory, schema: "0xa" });
  writeRegistered("REALMS_DEV", 49, { directory, schema: "0xa" });
  expect(recorded()).toEqual({ ...FIRST, [REGISTERED]: 49, [SCHEMAS_RUN]: ["0xa"] });
  writeLayout("REALMS_DEV", { shipped: GROWN, directory });
  expect(recorded()).toEqual({ ...GROWN, [REGISTERED]: 49, [SCHEMAS_RUN]: ["0xa"] });
  requireRecorded("REALMS_DEV", { shipped: GROWN, directory });
  writeLayout("REALMS", { shipped: GROWN, directory });
  const records = ["REALMS", "REALMS_DEV"].map((chain) =>
    JSON.parse(readFileSync(join(directory, `${chain}.json`), "utf8")),
  );
  expect(lastRegisteredRelease(records)).toBe(49);
  expect(lastRegisteredRelease(records.slice(0, 1))).toBeUndefined();
  expect(() => writeRegistered("REALMS_TEST", 1, { directory, schema: "0xa" })).toThrow("is not a permanent chain");
});

test("a chain's file keeps every schema it ran, and the line reads them from every chain's file", () => {
  writeLayout("REALMS", { shipped: FIRST, directory });
  writeLayout("REALMS_DEV", { shipped: FIRST, directory });
  expect(schemasRunOnEveryChain(directory)).toEqual([]);
  writeRegistered("REALMS_DEV", 49, { directory, schema: "0xa" });
  writeRegistered("REALMS_DEV", 50, { directory, schema: "0xb" });
  writeRegistered("REALMS_DEV", 51, { directory, schema: "0xb" });
  writeRegistered("REALMS", 50, { directory, schema: "0xb" });
  writeRegistered("REALMS", 52, { directory, schema: "0xc" });
  expect(recorded()[SCHEMAS_RUN]).toEqual(["0xa", "0xb"]);
  expect(schemasRunOnEveryChain(directory)).toEqual(["0xb", "0xc", "0xa"]);
});

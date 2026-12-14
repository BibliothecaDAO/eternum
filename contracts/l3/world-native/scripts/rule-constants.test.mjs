import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import {
  balanceIdentity,
  identifierConstants,
  readBalanceConstants,
  readDiscoveryBalance,
  readDevconHolders,
  readLogicSlots,
  readRuleConstants,
  readReleaseConstants,
  readStructureConstants,
} from "./rule-constants.mjs";
import { createHash } from "node:crypto";

const root = new URL("../", import.meta.url);

const readSchema = async () => JSON.parse(await readFile(new URL("schema/schema.json", root), "utf8"));
const readBalanceModule = () => readFile(new URL("schema/balance.gen.ts", root), "utf8");
const sha256 = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

test("the schema identity hashes every identifier and no tunable number", async () => {
  const { identity, ...wire } = await readSchema();
  assert.equal(sha256(wire), identity);
  const balance = await readBalanceConstants(root);
  const identifiers = identifierConstants(balance);
  assert.deepEqual(wire.identifierConstants, identifiers);
  const identifierNames = new Set(Object.values(identifiers).flatMap(Object.keys));
  assert.ok(["ENTRY_OPEN", "ENTRY_ROSTER", "ASH_FALL", "POWER"].every((name) => identifierNames.has(name)));
  const hashed = JSON.stringify(wire);
  const tunables = Object.values(balance)
    .flatMap(Object.keys)
    .filter((name) => !identifierNames.has(name));
  assert.ok(tunables.includes("RELIC_BLADE_BPS") && tunables.includes("POWER_DAMAGE_PERCENT"));
  for (const name of tunables) assert.equal(hashed.includes(`"${name}"`), false, name);
});

test("Oath identifiers are exactly the sixteen Oaths and the reroll marker", async () => {
  assert.deepEqual((await readSchema()).identifierConstants.oath, {
    GIANTS: 1,
    PERFECTION: 2,
    RAGE: 3,
    FOX: 4,
    TWINS: 5,
    FURY: 6,
    REFLECTION: 7,
    DETECTION: 8,
    SKILL: 9,
    BRILLIANCE: 10,
    PROTECTION: 11,
    POWER: 12,
    TITANS: 13,
    VITRIOL: 14,
    ANGER: 15,
    ENLIGHTENMENT: 16,
    REROLLED: 4096,
  });
});

const QUANTITY =
  /^(?:ITEM_PRICE_|PACK_PRICE_)|_(BPS|PERCENT|STAMINA|PER_[A-Z]+|FRAGMENTS|LIMIT|CAP|SHARE|COUNT|SIZE|SECONDS|PLAYERS|LEVEL|STEPS|BASE|SLOTS|STORES|RINGS|COST|AMOUNT|RATE|MAX|MIN|BELOW|ABOVE|UNDER|OVER|THRESHOLD|QTY)$/;
const HASHED_QUANTITIES = [
  "rule.FRONTIER_REPORT_GRACE_SECONDS",
  "rule.DEEP_KIND_COUNT",
  "rule.DEEP_GUARD_SLOTS",
  "quest.QUEST_COUNT",
  "race.STAGE_COUNT",
  "arrival.SLOTS_PER_DAY",
  "research.STOREROOM_LEVEL",
  "research.RANGE_LEVEL",
  "research.CONSCRIPTION_CAMP_LEVEL",
  "research.RATIONS_DEPOT_LEVEL",
  "research.SUPPLY_YARD_LEVEL",
  "research.SCOUTS_LODGE_LEVEL",
  "research.SHRINE_LORE_LEVEL",
  "research.SPIRE_LORE_LEVEL",
];

test("every constant is either a hashed identifier or a tunable number, and a quantity-named identifier is named here", async () => {
  const balance = await readBalanceConstants(root);
  const identifiers = identifierConstants(balance);
  const hashed = Object.entries(identifiers).flatMap(([group, constants]) =>
    Object.keys(constants).map((name) => `${group}.${name}`),
  );
  const tunable = Object.values(balance).flatMap((constants) =>
    Object.keys(constants).filter((name) => !Object.values(identifiers).some((ids) => Object.hasOwn(ids, name))),
  );
  assert.equal(hashed.length + tunable.length, Object.values(balance).flatMap(Object.keys).length);
  for (const name of tunable) assert.match(name, QUANTITY, `${name} is tunable without a unit`);
  assert.deepEqual(
    hashed.filter((name) => QUANTITY.test(name.split(".")[1])).toSorted(),
    HASHED_QUANTITIES.toSorted(),
    "a constant named like a quantity is hashed: rename it with a unit to make it tunable, or list it as an identifier",
  );
});

test("every release balance number outside a table or a record is named with its unit", async () => {
  const directory = new URL("src/balance/", root);
  const modules = (await readdir(directory)).filter((name) => name.endsWith(".cairo"));
  assert.ok(modules.includes("resources.cairo"));
  for (const module of modules) {
    const source = await readFile(new URL(module, directory), "utf8");
    for (const [, name, type] of source.matchAll(/^pub const ([A-Z][A-Z0-9_]*): ([^=]+)=/gm))
      if (/^(u\d+|i\d+|felt252)$/.test(type.trim()))
        assert.match(name, QUANTITY, `${module}: ${name} is tunable without a unit`);
  }
});

test("the published logic slots are the slots src/slots.cairo numbers, in their order", async () => {
  const slots = await readLogicSlots(root);
  assert.deepEqual(slots[0], { slot: 0, name: "season", contract: "SeasonLogic" });
  assert.deepEqual((await readSchema()).logicClasses, slots);
});

test("the game families the contract names are the families every reader is generated with", async () => {
  const families = (await readBalanceConstants(root)).nativeFamilyConstants;
  assert.deepEqual(families, { FRONTIER: 1, BLITZ: 2 });
  assert.deepEqual(identifierConstants(await readBalanceConstants(root)).family, families);
  const schemaModule = await readFile(new URL("schema/client.gen.ts", root), "utf8");
  for (const [name, id] of Object.entries(families)) assert.match(schemaModule, new RegExp(`"${name}": ${id}`));
});

test("the balance identity moves with a tunable number only, not with a rename or an identifier", () => {
  const balance = {
    nativeOathConstants: { POWER: 12, SKILL_BELOW_STAMINA: 10, POWER_DAMAGE_PERCENT: 20 },
  };
  const identity = balanceIdentity(balance);
  const renamed = { ...balance, nativeOathConstants: { POWER: 12, SKILL_UNDER_STAMINA: 10, POWER_DAMAGE_PERCENT: 20 } };
  assert.equal(balanceIdentity(renamed), identity);
  const identifier = { ...balance, nativeOathConstants: { ...balance.nativeOathConstants, POWER: 13 } };
  assert.equal(balanceIdentity(identifier), identity);
  const tuned = { ...balance, nativeOathConstants: { ...balance.nativeOathConstants, POWER_DAMAGE_PERCENT: 25 } };
  assert.notEqual(balanceIdentity(tuned), identity);
  const swapped = { ...balance, nativeOathConstants: { POWER: 12, SKILL_BELOW_STAMINA: 20, POWER_DAMAGE_PERCENT: 10 } };
  assert.notEqual(balanceIdentity(swapped), identity);
});

test("Frontier discovery weights and the empty-reveal limit are part of the balance identity", async () => {
  const discovery = await readDiscoveryBalance(root);
  const identity = balanceIdentity({}, discovery);
  const changedLimit = { ...discovery, empty_reveal_limit: discovery.empty_reveal_limit + 1 };
  assert.notEqual(balanceIdentity({}, changedLimit), identity);
  for (const [index, layer] of discovery.layers.entries()) {
    for (const name of Object.keys(layer)) {
      const changed = structuredClone(discovery);
      changed.layers[index][name]++;
      assert.notEqual(balanceIdentity({}, changed), identity, `layer ${index} ${name}`);
    }
  }
});

test("a change to Vitriol, Antidote or the Spire reveal limit changes the balance identity", async () => {
  const balance = await readBalanceConstants(root);
  const identity = balanceIdentity(balance);
  for (const [group, name] of [
    ["nativeOathConstants", "VITRIOL_TROOPS_PER_TICK"],
    ["nativeRuleConstants", "RELIC_ANTIDOTE_TROOPS_PER_RANK"],
    ["nativeRuleConstants", "SPIRE_REVEAL_LIMIT"],
  ]) {
    const changed = structuredClone(balance);
    assert.ok(Number.isSafeInteger(changed[group][name]), name);
    changed[group][name]++;
    assert.notEqual(balanceIdentity(changed), identity, name);
  }
});

test("the balance module publishes the identity of the numbers it carries", async () => {
  assert.match(
    await readBalanceModule(),
    new RegExp(
      `^export const nativeBalanceIdentity = "${balanceIdentity(await readBalanceConstants(root), await readDiscoveryBalance(root))}";$`,
      "m",
    ),
  );
});

test("a wire change changes the schema identity", async () => {
  const { identity, ...wire } = await readSchema();
  const changed = structuredClone(wire);
  changed.models[0].members[0].type = "core::integer::u8";
  assert.notEqual(sha256(changed), identity);
});

test("native rule constants publish their rule values in the generated balance module", async () => {
  const rules = await readRuleConstants(root);
  const balance = await readBalanceModule();
  for (const [name, value] of Object.entries(rules))
    assert.match(balance, new RegExp(`^  "?${name}"?: ${value},?$`, "m"));
});

test("a missing shared rule refuses schema generation instead of becoming a silent zero", async () => {
  const directory = await mkdtemp(join(tmpdir(), "shared-rule-test-"));
  try {
    await mkdir(join(directory, "src"));
    await writeFile(join(directory, "src/rules.cairo"), "pub const MAX: u32 = crate::days::MISSING;\n");
    await writeFile(
      join(directory, "src/day_schedule.cairo"),
      "pub const FRONTIER_REPORT_GRACE_SECONDS: u32 = 3600;\n",
    );
    await assert.rejects(readRuleConstants(pathToFileURL(directory + sep)), /Unknown shared rule constant MISSING/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the withdrawal reporting grace is shared with the ledger and exported to clients", async () => {
  const rules = await readRuleConstants(root);
  assert.equal(rules.FRONTIER_REPORT_GRACE_SECONDS, 3600);
  assert.equal(
    await realpath(new URL("src/day_schedule.cairo", root)),
    await realpath(new URL("../../l2/ledger/src/days.cairo", root)),
  );
});

test("release thresholds are generated for every reader, decoders included, in the schema module and not the balance module", async () => {
  const constants = await readReleaseConstants(root);
  const schemaModule = await readFile(new URL("schema/client.gen.ts", root), "utf8");
  for (const [name, release] of Object.entries(constants)) {
    assert.match(name, /_RELEASE$/, `${name} gates a release`);
    assert.match(schemaModule, new RegExp(`"${name}": ${release}`));
  }
  assert.doesNotMatch(await readBalanceModule(), /_RELEASE"/);
});

test("every release threshold is a release this commit ships or an earlier one", async () => {
  const shipped = (await readFile(new URL("../../../deploy/release/native-release.ts", root), "utf8")).match(
    /^  frontier: \{ family: [^,]+, release: ([0-9]+), since: [0-9]+, artifacts: "[^"]+" \},$/m,
  );
  assert.ok(shipped, "missing the Frontier release line");
  for (const [name, release] of Object.entries(await readReleaseConstants(root)))
    assert.ok(release <= Number(shipped[1]), `${name} is release ${release}, after the release this commit ships`);
});

test("a castle's labor store at each level is read from the release's structures, tables and records left out", async () => {
  const release = await mkdtemp(join(tmpdir(), "structure-constants-"));
  try {
    await mkdir(join(release, "src/balance"), { recursive: true });
    await writeFile(
      join(release, "src/balance/structures.cairo"),
      [
        "pub const BOARD: BoardRules = BoardRules { troop_store_deploys: 2, settlement_resource_cap: 6000 };",
        "pub const LABOR_STORES: [u32; 4] = [5000, 15000, 50000, 100000];",
        "pub const UPGRADE_LEVELS: [u8; 3] = [",
        "    1, 2,",
        "    3,",
        "];",
        "pub const BUILDINGS: [BuildingRow; 1] = [BuildingRow { category: 1, first_cost: 0 }];",
      ].join("\n"),
    );
    assert.deepEqual(await readStructureConstants(pathToFileURL(release + sep)), {
      LABOR_STORES: [5000, 15000, 50000, 100000],
      UPGRADE_LEVELS: [1, 2, 3],
    });
    await writeFile(
      join(release, "src/balance/structures.cairo"),
      "pub const LABOR_STORES: [u32; 4] = [5000, 15000, 50000];",
    );
    await assert.rejects(readStructureConstants(pathToFileURL(release + sep)), /declares 4 values and lists 3/);
  } finally {
    await rm(release, { recursive: true, force: true });
  }
});

test("the release in the tree stores 5k, 15k, 50k and 100k labor by castle level", async () => {
  assert.deepEqual((await readStructureConstants(root)).LABOR_STORES, [5000, 15000, 50000, 100000]);
});

test("devcon holders are read from src/devcon_holders.cairo with strict ordering and no overlap", async () => {
  const holders = await readDevconHolders(root);
  assert.equal(holders.GOLDEN_DEVCON_HOLDERS.length, 9);
  assert.equal(holders.REGULAR_DEVCON_HOLDERS.length, 116);
  const overlap = holders.GOLDEN_DEVCON_HOLDERS.filter((address) => holders.REGULAR_DEVCON_HOLDERS.includes(address));
  assert.deepEqual(overlap, []);

  const scratch = await mkdtemp(join(tmpdir(), "devcon-holders-"));
  try {
    await mkdir(join(scratch, "src"), { recursive: true });
    await writeFile(
      join(scratch, "src/devcon_holders.cairo"),
      [
        "pub const GOLDEN_DEVCON_HOLDERS: [felt252; 1] = [0x10];",
        "pub const REGULAR_DEVCON_HOLDERS: [felt252; 1] = [0x10];",
      ].join("\n"),
    );
    await assert.rejects(readDevconHolders(pathToFileURL(scratch + sep)), /overlap/);

    await writeFile(
      join(scratch, "src/devcon_holders.cairo"),
      [
        "pub const GOLDEN_DEVCON_HOLDERS: [felt252; 2] = [0x20, 0x10];",
        "pub const REGULAR_DEVCON_HOLDERS: [felt252; 1] = [0x30];",
      ].join("\n"),
    );
    await assert.rejects(readDevconHolders(pathToFileURL(scratch + sep)), /strictly sorted ascending/);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

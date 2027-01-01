import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import {
  balanceIdentity,
  readPublishedBalance,
  identifierConstants,
  readBalanceConstants,
  readRingRules,
  readLogicSlots,
  readRuleConstants,
  readReleaseConstants,
  readStructureConstants,
} from "./rule-constants.mjs";
import * as balanceModule from "../schema/balance.gen.ts";
import { shopOffers } from "../../../../config/source/frontier/offers.ts";
import { createHash } from "node:crypto";

const root = new URL("../", import.meta.url);

const readSchema = async () => JSON.parse(await readFile(new URL("schema/schema.json", root), "utf8"));
const readBalanceModule = () => readFile(new URL("schema/balance.gen.ts", root), "utf8");
const { nativeBalanceIdentity, ...publishedTables } = structuredClone({ ...balanceModule });
const sha256 = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

test("the schema identity hashes every identifier and no tunable number", async () => {
  const { identity, ...wire } = await readSchema();
  assert.equal(sha256(wire), identity);
  const balance = await readBalanceConstants(root);
  const identifiers = identifierConstants(balance);
  assert.deepEqual(wire.identifierConstants, identifiers);
  const identifierNames = new Set(Object.values(identifiers).flatMap(Object.keys));
  assert.ok(["ENTRY_OPEN", "ENTRY_ROSTER", "POWER"].every((name) => identifierNames.has(name)));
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
  /^ITEM_PRICE_|_(BPS|PERCENT|STAMINA|DISCOUNT|PER_[A-Z]+|FRAGMENTS|LIMIT|CAP|SHARE|COUNT|SIZE|SECONDS|PLAYERS|LEVEL|STEPS|BASE|SLOTS|STORES|LEVELS|RINGS|COST|AMOUNT|RATE|MAX|MIN|BELOW|ABOVE|UNDER|OVER|THRESHOLD|KINDS)$/;
const HASHED_QUANTITIES = [
  "rule.FRONTIER_REPORT_GRACE_SECONDS",
  "rule.DEEP_KIND_COUNT",
  "rule.DEEP_GUARD_SLOTS",
  "quest.QUEST_COUNT",
  "ring.RING_COUNT",
  "arrival.SLOTS_PER_DAY",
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

test("the balance identity moves with a number, not with a rename", () => {
  const balance = {
    nativeOathConstants: { POWER: 12, SKILL_EXECUTION_PERCENT: 10, POWER_DAMAGE_PERCENT: 20 },
  };
  const identity = balanceIdentity(balance);
  const renamed = { ...balance, nativeOathConstants: { POWER: 12, EXECUTION_THRESHOLD: 10, POWER_DAMAGE_PERCENT: 20 } };
  assert.equal(balanceIdentity(renamed), identity);
  const tuned = { ...balance, nativeOathConstants: { ...balance.nativeOathConstants, POWER_DAMAGE_PERCENT: 25 } };
  assert.notEqual(balanceIdentity(tuned), identity);
  const swapped = {
    ...balance,
    nativeOathConstants: { POWER: 12, SKILL_EXECUTION_PERCENT: 20, POWER_DAMAGE_PERCENT: 10 },
  };
  assert.notEqual(balanceIdentity(swapped), identity);
});

test("every number of a ring's rules is part of the balance identity", async () => {
  const rules = await readRingRules(root);
  const identity = balanceIdentity({}, rules);
  for (const [layer, rings] of rules.entries())
    for (const [ring, { discovery, ...numbers }] of rings.entries()) {
      for (const name of Object.keys(numbers)) {
        const changed = structuredClone(rules);
        changed[layer][ring][name]++;
        assert.notEqual(balanceIdentity({}, changed), identity, `layer ${layer} ring ${ring + 1} ${name}`);
      }
      for (const name of Object.keys(discovery)) {
        const changed = structuredClone(rules);
        changed[layer][ring].discovery[name]++;
        assert.notEqual(balanceIdentity({}, changed), identity, `layer ${layer} ring ${ring + 1} ${name}`);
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

test("an offer's price, contents and repeat are part of the balance identity", () => {
  const identity = balanceIdentity({ nativeOffers: shopOffers });
  for (const change of [
    { cents: 399 },
    { fragments: 501 },
    { items: [] },
    { questBoostDays: 6 },
    { archerSkin: true },
    { repeat: "always" },
  ]) {
    const changed = { ...shopOffers, Welcome: { ...shopOffers.Welcome, ...change } };
    assert.notEqual(balanceIdentity({ nativeOffers: changed }), identity, JSON.stringify(change));
  }
  const shownLater = { ...shopOffers, Welcome: { ...shopOffers.Welcome, moment: "cityCastle" } };
  assert.equal(balanceIdentity({ nativeOffers: shownLater }), identity);
});

test("every number the balance module exports is part of the balance identity", () => {
  const identity = balanceIdentity(publishedTables);
  const moveEach = (table, path) => {
    let moved = 0;
    for (const [key, value] of Object.entries(table)) {
      if (typeof value === "object" && value !== null) moved += moveEach(value, [...path, key]);
      if (typeof value !== "number") continue;
      table[key] = value + 1;
      assert.notEqual(balanceIdentity(publishedTables), identity, [...path, key].join("."));
      table[key] = value;
      moved++;
    }
    return moved;
  };
  for (const [name, table] of Object.entries(publishedTables)) assert.ok(moveEach(table, [name]) > 0, name);
  assert.equal(balanceIdentity(publishedTables), identity);
});

test("the balance module exports the published balance and its identity, and nothing beside them", async () => {
  const { nativeSurfaceLand: surfaceLand } = publishedTables;
  const published = await readPublishedBalance(root, { surfaceLand, shopOffers });
  assert.deepEqual(publishedTables, JSON.parse(JSON.stringify(published)));
  assert.equal(nativeBalanceIdentity, balanceIdentity(published, await readRingRules(root)));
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
  const shipped = JSON.parse(await readFile(new URL("schema/release-definition.json", root), "utf8")).release;
  for (const [name, release] of Object.entries(await readReleaseConstants(root)))
    assert.ok(release <= shipped, `${name} is release ${release}, after the release this commit ships`);
});

test("the levels each building opens at are read from the release's structures, tables and records left out", async () => {
  const release = await mkdtemp(join(tmpdir(), "structure-constants-"));
  try {
    await mkdir(join(release, "src/balance"), { recursive: true });
    await writeFile(
      join(release, "src/balance/structures.cairo"),
      [
        "pub const BOARD: BoardRules = BoardRules { output_step_bps: 5000, settlement_resource_cap: 6000 };",
        "pub const OPENS_AT_LEVELS: [u8; 4] = [0, 1, 2, 3];",
        "pub const UPGRADE_LEVELS: [u8; 3] = [",
        "    1, 2,",
        "    3,",
        "];",
        "pub const BUILDINGS: [BuildingRow; 1] = [BuildingRow { category: 1, first_cost: 0 }];",
      ].join("\n"),
    );
    assert.deepEqual(await readStructureConstants(pathToFileURL(release + sep)), {
      OPENS_AT_LEVELS: [0, 1, 2, 3],
      UPGRADE_LEVELS: [1, 2, 3],
    });
    await writeFile(join(release, "src/balance/structures.cairo"), "pub const OPENS_AT_LEVELS: [u8; 4] = [0, 1, 2];");
    await assert.rejects(readStructureConstants(pathToFileURL(release + sep)), /declares 4 values and lists 3/);
  } finally {
    await rm(release, { recursive: true, force: true });
  }
});

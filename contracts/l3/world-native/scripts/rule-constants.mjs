import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const TUNABLE =
  /^ITEM_PRICE_|_(BPS|PERCENT|STAMINA|PER_TICK|PER_RANK|PER_GLORY|PER_POINT|PER_RELIC|FRAGMENTS|LIMIT|CAP|SHARE|BASE|STEPS|STORES|LEVELS|KINDS)$/;

export function identifierConstants(balance) {
  return Object.fromEntries(
    Object.entries(balance)
      .map(([group, constants]) => [
        group.replace(/^native(\w)(\w*)Constants$/, (_match, first, rest) => first.toLowerCase() + rest),
        Object.fromEntries(Object.entries(constants).filter(([name]) => !TUNABLE.test(name))),
      ])
      .filter(([, constants]) => Object.keys(constants).length > 0),
  );
}

export function balanceIdentity(balance, ringRules, offers = {}) {
  const numbers = Object.entries(balance)
    .flatMap(([, constants]) => Object.entries(constants).filter(([name]) => TUNABLE.test(name)))
    .map(([, value]) => value);
  if (ringRules) {
    const ringNumbers = ringRules
      .flat()
      .flatMap(({ discovery, ...rule }) => [...Object.values(rule), ...Object.values(discovery)]);
    if (ringNumbers.some((number) => !Number.isSafeInteger(number)))
      throw new Error("Each ring's rules must be whole numbers");
    numbers.push(...ringNumbers);
  }
  for (const { cents, fragments, items, questBoostDays, repeat } of Object.values(offers))
    numbers.push(cents, fragments, ...items.flatMap(({ kind, count }) => [kind, count]), questBoostDays, repeat);
  return createHash("sha256").update(JSON.stringify(numbers)).digest("hex");
}

export async function readRingRules(root) {
  const release = JSON.parse(await readFile(new URL("schema/release-definition.json", root), "utf8"));
  const rules = release.definition.settlement.rings?.rules;
  if (!rules) throw new Error("The Frontier release definition is missing its ring rules");
  return rules;
}

export async function readBalanceConstants(root) {
  return {
    nativeRuleConstants: await readRuleConstants(root),
    nativeRingConstants: await readRingConstants(root),
    nativeQuestConstants: await readQuestConstants(root),
    nativeBaneConstants: await readBaneConstants(root),
    nativeRaceConstants: await readRaceConstants(root),
    nativeAchievementConstants: await readAchievementConstants(root),
    nativeArrivalConstants: await readArrivalConstants(root),
    nativeOathConstants: await readOathConstants(root),
    nativeResearchConstants: await readResearchConstants(root),
    nativeFragmentConstants: await readFragmentConstants(root),
    nativeFamilyConstants: await readFamilyConstants(root),
    nativeStructureConstants: await readStructureConstants(root),
    nativeRealmSkinConstants: await readRealmSkinConstants(root),
    nativeArmySkinConstants: await readArmySkinConstants(root),
  };
}

export async function readRuleConstants(root) {
  const [source, days] = await Promise.all([
    readFile(new URL("src/rules.cairo", root), "utf8"),
    readFile(new URL("src/day_schedule.cairo", root), "utf8"),
  ]);
  const shared = unsignedConstants(days);
  const resolved = source.replace(
    /^pub const ([A-Z][A-Z0-9_]*): u32 = crate::days::([A-Z][A-Z0-9_]*);$/gm,
    (_line, name, alias) => {
      if (!Object.hasOwn(shared, alias)) throw new Error(`Unknown shared rule constant ${alias}`);
      return `pub const ${name}: u32 = ${shared[alias]};`;
    },
  );
  return unsignedConstants(resolved);
}

function unsignedConstants(source, widths = "8|32") {
  return Object.fromEntries(
    [...source.matchAll(new RegExp(`^pub const ([A-Z][A-Z0-9_]*): u(?:${widths}) = ([0-9]+);$`, "gm"))].map(
      ([, name, value]) => [name, Number(value)],
    ),
  );
}

export async function readBlitzMapConstants(root) {
  return unsignedConstants(await readFile(new URL("src/balance/blitz/map.cairo", root), "utf8"), "32|128");
}

async function readRingConstants(root) {
  const [rings, balance] = await Promise.all(
    ["expeditions", "balance/expeditions"].map((name) => readFile(new URL(`src/${name}.cairo`, root), "utf8")),
  );
  return { ...unsignedConstants(rings), ...unsignedConstants(balance) };
}

async function readQuestConstants(root) {
  return unsignedConstants(await readFile(new URL("src/quests.cairo", root), "utf8"));
}

export async function readBlitzBuildingConstants(root) {
  return unsignedLists(await readFile(new URL("src/balance/blitz/structures.cairo", root), "utf8"));
}

export async function readStructureConstants(root) {
  return unsignedLists(await readFile(new URL("src/balance/structures.cairo", root), "utf8"));
}

export async function readBlitzFinds(root) {
  const [structures, resources] = await Promise.all(
    ["structures", "resources"].map((name) => readFile(new URL(`src/balance/blitz/${name}.cairo`, root), "utf8")),
  );
  return {
    MINE_FLOWS: rowsOf(resources, "MINE_KINDS").map(({ resource_type, production_rate }) => ({
      resource_type,
      rate: production_rate,
    })),
    CAMP_LABOR_RATE: unsignedConstants(structures, "64").CAMP_LABOR_RATE,
  };
}

function rowsOf(source, table) {
  const found = new RegExp(`^pub const ${table}: \\[\\w+; ([0-9]+)\\] = \\[([^\\]]*)\\];$`, "m").exec(source);
  if (!found) throw new Error(`Missing the ${table} table`);
  const rows = [...found[2].matchAll(/\{([^}]*)\}/g)].map(([, fields]) =>
    Object.fromEntries([...fields.matchAll(/(\w+): ([0-9]+)/g)].map(([, name, value]) => [name, Number(value)])),
  );
  if (rows.length !== Number(found[1])) throw new Error(`${table} declares ${found[1]} rows and lists ${rows.length}`);
  return rows;
}

export async function readLands(root) {
  return {
    frontier: unsignedLists(await readFile(new URL("src/balance/land.cairo", root), "utf8")),
    blitz: unsignedLists(await readFile(new URL("src/balance/blitz/land.cairo", root), "utf8")),
  };
}

function unsignedLists(source, widths = "8|16|32") {
  return Object.fromEntries(
    [
      ...source.matchAll(
        new RegExp(`^pub const ([A-Z][A-Z0-9_]*): \\[u(?:${widths}); ([0-9]+)\\] = \\[([0-9,\\s]*)\\];$`, "gm"),
      ),
    ].map(([, name, length, body]) => {
      const values = body
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
        .map(Number);
      if (values.length !== Number(length))
        throw new Error(`${name} declares ${length} values and lists ${values.length}`);
      return [name, values];
    }),
  );
}

async function readResearchConstants(root) {
  return unsignedConstants(await readFile(new URL("src/research.cairo", root), "utf8"), "8");
}

async function readOathConstants(root) {
  return unsignedConstants(await readFile(new URL("src/oaths.cairo", root), "utf8"), "8|16");
}

async function readFamilyConstants(root) {
  return unsignedConstants(await readFile(new URL("src/game.cairo", root), "utf8"), "8");
}

async function readRealmSkinConstants(root) {
  return unsignedConstants(await readFile(new URL("src/names.cairo", root), "utf8"), "8");
}

async function readArmySkinConstants(root) {
  return unsignedConstants(await readFile(new URL("src/names.cairo", root), "utf8"), "16");
}

async function readFragmentConstants(root) {
  const source = await readFile(new URL("src/fragments.cairo", root), "utf8");
  return { ...unsignedConstants(source, "8|16|32"), ...unsignedLists(source) };
}

async function readArrivalConstants(root) {
  const { SLOTS_PER_DAY } = unsignedConstants(await readFile(new URL("src/arrivals.cairo", root), "utf8"), "8");
  if (SLOTS_PER_DAY === undefined) throw new Error("Missing Cairo arrival slot count");
  return { SLOTS_PER_DAY };
}

export async function readLogicSlots(root) {
  const { FRONTIER_SLOTS, ...slots } = unsignedConstants(await readFile(new URL("src/slots.cairo", root), "utf8"), "8");
  const ordered = Object.entries(slots).sort(([, left], [, right]) => left - right);
  if (ordered.length !== FRONTIER_SLOTS || ordered.some(([, slot], index) => slot !== index))
    throw new Error("Cairo logic slots must number 0 to FRONTIER_SLOTS - 1");
  return ordered.map(([constant, slot]) => {
    const name = constant.toLowerCase();
    return { slot, name, contract: `${name[0].toUpperCase()}${name.slice(1)}Logic` };
  });
}

/** Release behavior is not part of the immutable fact wire schema. */
export async function readReleaseConstants(root) {
  return unsignedConstants(await readFile(new URL("src/logic/release.cairo", root), "utf8"));
}

async function readRaceConstants(root) {
  return unsignedConstants(await readFile(new URL("src/race.cairo", root), "utf8"));
}

async function readAchievementConstants(root) {
  const [names, balance] = await Promise.all(
    ["achievements", "balance/glory"].map((name) => readFile(new URL(`src/${name}.cairo`, root), "utf8")),
  );
  return {
    ...unsignedConstants(names, "8"),
    ...unsignedConstants(balance, "8|16"),
    ...unsignedLists(balance, "32|128"),
  };
}

async function readBaneConstants(root) {
  const source = await readFile(new URL("src/banes.cairo", root), "utf8");
  const quests = await readQuestConstants(root);
  const resolved = source.replace(
    /^pub const ([A-Z][A-Z0-9_]*): u8 = crate::quests::([A-Z][A-Z0-9_]*);$/gm,
    (_line, name, quest) => {
      if (!Object.hasOwn(quests, quest)) throw new Error(`Unknown bane quest ${quest}`);
      return `pub const ${name}: u8 = ${quests[quest]};`;
    },
  );
  return unsignedConstants(resolved);
}

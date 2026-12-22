import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  blitzPointRules,
  blitzReleaseDefinition,
  type buildNativePreset,
  seasonOneReleaseDefinition,
} from "../../../../config/deployer/clean/config/native-preset";
import {
  blitzExplorationRewards,
  blitzLandOfBiome,
  blitzLands,
  blitzCastleFor,
  blitzRaises,
  blitzRating,
} from "../../../../config/source/blitz/balance";
import { blitzMap, type BlitzPlace } from "../../../../config/source/blitz/map";
import { frontierLandOfBiome, frontierLands } from "../../../../config/source/frontier/base";
import { shopOffers, type OfferRepeat, type ShopOffer } from "../../../../config/source/frontier/offers";
import { FRONTIER_S1_PRESET_ID } from "../../../../config/source/common/native-preset-modes";
import { nativePresetForId } from "../../../../config/source/native";
import { BiomeType, BiomeTypeToId, RESOURCE_PRECISION } from "../../../../packages/types/src/constants";
import { troopTypeIndex } from "../../../../packages/types/src/types/common";
import { archiveOutgoingRelease, releaseDefinitionText } from "../codec/release-definition";
import { NATIVE_RELEASES, RELEASE_NAMES, type ReleaseName } from "../../../../deploy/release/native-release";
import wireIds from "../schema/wire-ids.json";

type PresetDefinition = ReturnType<typeof buildNativePreset>;
type CairoValue = bigint | number | boolean | string | CairoRow;
type CairoRow = { [field: string]: CairoValue };
type CairoScalar = Exclude<CairoValue, CairoRow>;
type QuestRules = {
  base_counts: CairoScalar[];
  labor: CairoScalar;
  essence: CairoScalar;
  bonus_percent: CairoScalar;
};
type GloryRules = {
  glory_by_steps: CairoScalar[];
  quest_renown_percent: CairoScalar;
  renown_quest_limit: CairoScalar;
  garden_place_kinds: CairoScalar;
  tactician_foe_percent: CairoScalar;
  tactician_loss_percent: CairoScalar;
  raider_held_ticks: CairoScalar;
  warlord_troops_per_realm: CairoScalar;
  achievement_steps: CairoScalar[];
};
type BaneRules = {
  chance_step: CairoScalar;
  quorum_percent: CairoScalar;
  beast_percent: CairoScalar;
  stamina_percent: CairoScalar;
  production_percent: CairoScalar;
  quest_counts: CairoScalar[];
};

const FRONTIER = "the Frontier Season 1 preset";
const BLITZ = "the Blitz preset";
const world = new URL("../", import.meta.url);
const GAME_OVERRIDES = new Set(["biome_climate_config", "map_center_offset"]);
const SWITCHES = new Set(["command_mask", "mode_rules", "day_unit_seconds", "entry_rule"]);
const LOGIC_MODE_RULES = ["HOME_REWARDS", "UNOWNED_TARGETS", "DEPTH_CONTENTS", "REVEAL_SUPPLIES"];
const CHOOSE_OATH = wireIds.commands.find(({ name }) => name === "ChooseOath")!.id;
const RULE_SCALARS: Record<string, string> = { spire_travel_essence_cost: "u128", relic_seconds_per_rank: "u32" };

export function balanceModules(definition: PresetDefinition): Record<string, string> {
  assertPayWithinStage(definition.economy);
  return {
    resources: resourcesModule(definition.resources),
    structures: structuresModule(definition.structures),
    rules: rulesModule(definition.rules, assertSwitchesPlayable),
    land: landModule(frontierLands, frontierLandOfBiome),
    troops: troopsModule(definition.troops),
    expeditions: expeditionsModule(definition),
    quests: questsModule(present<QuestRules>(definition.economy.quests, "daily quests")),
    banes: banesModule(present<BaneRules>(definition.economy.banes, "world banes"), quietDays()),
    deep: deepModule(
      present<DeepRow>(definition.economy.deep, "the Deep"),
      definition.economy.deep_rings ?? [],
      definition.settlement.spacing,
    ),
    race: raceModule(present<CairoRow>(definition.economy.race, "the race")),
    glory: gloryModule(present<GloryRules>(definition.economy.glory, "Glory"), achievementNames()),
    settlement: settlementModule(definition.settlement),
    offers: offersModule(shopOffers),
  };
}

export function blitzBalanceModules(definition: PresetDefinition): Record<string, string> {
  return {
    resources: resourcesModule(definition.resources),
    structures: blitzStructuresModule(definition.structures),
    rules: rulesModule(definition.rules, assertBlitzSwitches),
    troops: blitzTroopsModule(definition.troops),
    settlement: blitzSettlementModule(definition.settlement),
    points: blitzPointsModule(
      blitzPointRules(),
      present<{ points_to_win: bigint }>(definition.economy.blitz, "the points to win"),
    ),
    exploration: blitzExplorationModule(blitzExplorationRewards),
    land: landModule(blitzLands, blitzLandOfBiome),
    rating: blitzRatingModule(blitzRating),
    map: blitzMapModule(blitzMap),
    offers: offersModule(shopOffers),
  };
}

const CURRENT_DEFINITIONS: Record<ReleaseName, string> = {
  frontier: "schema/release-definition.json",
  blitz: "schema/blitz-release-definition.json",
};

export function writeRelease(definitions: Record<ReleaseName, PresetDefinition>): void {
  writeBalanceModules(balanceModules(definitions.frontier), blitzBalanceModules(definitions.blitz));
  for (const name of RELEASE_NAMES) writeReleaseDefinition(name, definitions[name]);
}

function writeReleaseDefinition(name: ReleaseName, definition: PresetDefinition): void {
  const path = new URL(CURRENT_DEFINITIONS[name], world);
  const incoming = releaseDefinitionText(NATIVE_RELEASES[name].release, definition);
  if (existsSync(path)) archiveOutgoing(JSON.parse(readFileSync(path, "utf8")), JSON.parse(incoming));
  writeFileSync(path, incoming);
}

function archiveOutgoing(
  outgoing: Parameters<typeof archiveOutgoingRelease>[1],
  incoming: Parameters<typeof archiveOutgoingRelease>[2],
): void {
  const archivePath = new URL("schema/release-definitions.json", world);
  const archive = JSON.parse(readFileSync(archivePath, "utf8"));
  const next = archiveOutgoingRelease(archive, outgoing, incoming);
  if (next !== archive) writeFileSync(archivePath, `${JSON.stringify(next, null, 2)}\n`);
}

function writeBalanceModules(frontier: Record<string, string>, blitz: Record<string, string>): void {
  mkdirSync(new URL("src/balance/blitz/", world), { recursive: true });
  const paths = [
    writeModule("src/balance.cairo", "the release definitions", familyDeclarations(frontier, blitz)),
    ...Object.entries(frontier).map(([group, body]) => writeModule(`src/balance/${group}.cairo`, FRONTIER, [body])),
    writeModule(
      "src/balance/blitz.cairo",
      BLITZ,
      Object.keys(blitz).map((group) => `pub mod ${group};`),
    ),
    ...Object.entries(blitz).map(([group, body]) => writeModule(`src/balance/blitz/${group}.cairo`, BLITZ, [body])),
  ];
  for (const path of paths) execFileSync("scarb", ["fmt", path], { cwd: fileURLToPath(world), encoding: "utf8" });
}

function familyDeclarations(frontier: Record<string, string>, blitz: Record<string, string>): string[] {
  return [
    '#[cfg(feature: "blitz")]',
    "mod blitz;",
    '#[cfg(feature: "blitz")]',
    `pub use blitz::{${Object.keys(blitz).join(", ")}};`,
    ...Object.keys(frontier).flatMap((group) => ['#[cfg(not(feature: "blitz"))]', `pub mod ${group};`]),
  ];
}

function writeModule(path: string, source: string, lines: string[]): string {
  const file = fileURLToPath(new URL(path, world));
  const header = `// @generated by scripts/balance-modules.ts from ${source}. DO NOT EDIT.`;
  writeFileSync(file, [header, ...lines].join("\n") + "\n");
  return file;
}

function resourcesModule(resources: PresetDefinition["resources"]): string {
  const inputs: CairoRow[] = [];
  const recipes = resources.production.map(({ recipe }) => {
    const first_input = inputs.length;
    inputs.push(...recipe.simple_inputs, ...recipe.complex_inputs);
    return {
      simple_output: recipe.simple_output,
      complex_output: recipe.complex_output,
      first_input,
      simple_count: recipe.simple_inputs.length,
      complex_count: recipe.complex_inputs.length,
    };
  });
  const kinds = resources.mine_kinds.map(({ kind, config }, index) => {
    if (kind !== index + 1)
      throw new Error(`Mine kinds must number 1 to ${resources.mine_kinds.length}, found ${kind}`);
    return config;
  });
  return [
    "use crate::mines::{MineKindConfig, MineWeight};",
    "use crate::production::RecipeRow;",
    "use crate::resources::{ResourceAmount, ResourceRule};",
    table("RESOURCE_RULES", "ResourceRule", resources.resources),
    table("RECIPES", "RecipeRow", recipes),
    table("RECIPE_INPUTS", "ResourceAmount", inputs),
    table("MINE_KINDS", "MineKindConfig", kinds),
    table("SURFACE_MINES", "MineWeight", resources.surface_mines),
  ].join("\n\n");
}

type ResearchRules = {
  first_essence: CairoScalar[];
  doctrine_step_bps: CairoScalar;
  homecoming_step_bps: CairoScalar;
  rows: CairoRow[];
};

function structuresModule(structures: PresetDefinition["structures"]): string {
  const board = present<CairoRow>(structures.board, "a realm board");
  const research = present<ResearchRules>(structures.research_rules, "research");
  const nature = present<{ gains: CairoRow[] }>(structures.nature_rules, "nature places");
  return [
    "use crate::buildings::{BoardRules, BuildingRow, NatureGain};",
    "use crate::research::ResearchRow;",
    "use crate::resources::ResourceAmount;",
    "use crate::upgrades::UpgradeRow;",
    record("BOARD", "BoardRules", board),
    ...buildingTables(structures),
    opensAtLevels(structures),
    numbers("RESEARCH_FIRST_ESSENCE", "u128", research.first_essence),
    number("DOCTRINE_STEP_BPS", "u16", research.doctrine_step_bps),
    number("HOMECOMING_STEP_BPS", "u16", research.homecoming_step_bps),
    table("RESEARCH_ROWS", "ResearchRow", research.rows),
    table("NATURE_GAINS", "NatureGain", nature.gains),
    ...growthTables(structures),
  ].join("\n\n");
}

function blitzPointsModule(
  { capture_points, hyperstructure_capture_points, explore_points }: ReturnType<typeof blitzPointRules>,
  { points_to_win }: { points_to_win: bigint },
): string {
  return [
    number("CAPTURE_POINTS", "u128", capture_points),
    number("HYPERSTRUCTURE_CAPTURE_POINTS", "u128", hyperstructure_capture_points),
    number("EXPLORE_POINTS", "u128", explore_points),
    number("POINTS_TO_WIN", "u128", points_to_win),
  ].join("\n\n");
}

function blitzExplorationModule(rewards: typeof blitzExplorationRewards): string {
  if (rewards.length === 0 || rewards.some(({ weight }) => weight <= 0))
    throw new Error("A Blitz reveal pays from a pool of weighted rows");
  return [
    "use crate::exploration_rewards::ExplorationReward;",
    table("EXPLORATION_REWARDS", "ExplorationReward", rewards),
  ].join("\n\n");
}

function landModule(
  lands: Partial<typeof blitzLands>,
  landOfBiome: Partial<Record<BiomeType, keyof typeof blitzLands>>,
): string {
  const kinds = Object.keys(lands);
  const landNumbers = Object.entries(BiomeTypeToId)
    .sort(([, left], [, right]) => left - right)
    .map(([biome]) => {
      const land = landOfBiome[biome as BiomeType];
      return land === undefined ? 0 : kinds.indexOf(land) + 1;
    });
  return [
    numbers("LAND_OF_BIOME", "u8", landNumbers),
    numbers(
      "STRONG_TROOP_OF_LAND",
      "u8",
      Object.values(lands).map(({ strong }) => troopTypeIndex(strong)),
    ),
    numbers(
      "WEAK_TROOP_OF_LAND",
      "u8",
      Object.values(lands).map(({ weak }) => troopTypeIndex(weak)),
    ),
  ].join("\n\n");
}

const CAIRO_REPEAT = {
  always: "Always",
  season: "Season",
  account: "Account",
  boon: "Boon",
} as const satisfies Record<OfferRepeat, string>;

function offersModule(offers: Record<string, ShopOffer>): string {
  const ids = cairoVariants("src/fragments.cairo", "ShopPackId");
  const kinds = cairoVariants("src/fragments.cairo", "ShopItemKind");
  if (ids.join() !== Object.keys(offers).join())
    throw new Error(`The offers must be the packs the contract numbers, in their order: ${ids.join(", ")}`);
  return list(
    "OFFERS",
    "crate::fragments::ShopOffer",
    Object.values(offers).map((offer) => cairoOffer(offer, kinds)),
  );
}

function cairoOffer(offer: ShopOffer, kinds: string[]): string {
  const counts = kinds.map((kind) => offer.items.find((item) => item.kind === kind)?.count ?? 0);
  return `crate::fragments::ShopOffer { ${[
    `repeat: crate::fragments::OfferRepeat::${CAIRO_REPEAT[offer.repeat]}`,
    `fragments: ${offer.fragments}`,
    `item_counts: [${counts.join(", ")}]`,
    `quest_boost_days: ${offer.questBoostDays}`,
    `archer_skin: ${offer.archerSkin}`,
  ].join(", ")} }`;
}

function blitzRatingModule(rating: typeof blitzRating): string {
  if (rating.floor <= 0 || rating.start < rating.floor || rating.spread <= 0 || rating.maxChange <= 0 || rating.k <= 0)
    throw new Error("A Blitz rating needs a floor, a start above it and a spread, change and k above zero");
  if (rating.resetPercent < 0 || rating.resetPercent > 100)
    throw new Error("A Blitz season resets a rating by a share between 0 and 100 percent");
  return [
    number("RATING_START", "u128", rating.start),
    number("RATING_FLOOR", "u128", rating.floor),
    number("RATING_MEAN", "u128", rating.mean),
    number("RATING_SPREAD", "u128", rating.spread),
    number("RATING_MAX_CHANGE", "u128", rating.maxChange),
    number("RATING_K", "u128", rating.k),
    number("RATING_REGRESSION_BPS", "u128", rating.regressionBps),
    number("RATING_RESET_PERCENT", "u128", rating.resetPercent),
  ].join("\n\n");
}

function blitzMapModule(map: typeof blitzMap): string {
  const {
    edge,
    realms,
    camps,
    hyperstructures,
    pointsPerSecond,
    riftsInHundredTiles,
    campsInHundredTiles,
    settleLaborForEachRealmHeld,
  } = map;
  const places = [...realms.map(({ place }) => place), ...camps, ...hyperstructures];
  if (places.some((place) => stepsFromCenter(place) > edge)) throw new Error("A Blitz place lies outside the map");
  if (new Set(places.map(String)).size !== places.length) throw new Error("Two Blitz places share a tile");
  return [
    "use crate::logic::blitz::map::{Place, RealmPlace};",
    number("EDGE_STEPS", "u32", edge),
    list(
      "REALM_PLACES",
      "RealmPlace",
      realms.map(
        ({ place, armyDirection }) => `RealmPlace { place: ${cairoPlace(place)}, army_direction: ${armyDirection} }`,
      ),
    ),
    list("CAMP_PLACES", "Place", camps.map(cairoPlace)),
    list("HYPERSTRUCTURE_PLACES", "Place", hyperstructures.map(cairoPlace)),
    number("CENTER_POINTS_PER_SECOND", "u32", pointsPerSecond.center),
    number("BORDER_POINTS_PER_SECOND", "u32", pointsPerSecond.border),
    number("RIFTS_IN_10K_TILES", "u128", riftsInHundredTiles * 100),
    number("CAMPS_IN_10K_TILES", "u128", campsInHundredTiles * 100),
    number("SETTLE_LABOR", "u128", settleLaborForEachRealmHeld * RESOURCE_PRECISION),
  ].join("\n\n");
}

const cairoPlace = ([east, northEast]: BlitzPlace): string => `Place { east: ${east}, north_east: ${northEast} }`;

const stepsFromCenter = ([east, northEast]: BlitzPlace): number =>
  Math.max(Math.abs(east), Math.abs(northEast), Math.abs(east + northEast));

function blitzStructuresModule(structures: PresetDefinition["structures"]): string {
  if (structures.board.isSome() || structures.research_rules.isSome() || structures.nature_rules.isSome())
    throw new Error("Blitz has no realm board, no research and no nature places");
  return [
    "use crate::buildings::BuildingRow;",
    "use crate::resources::ResourceAmount;",
    "use crate::upgrades::UpgradeRow;",
    ...buildingTables(structures),
    ...raiseTables(structures.buildings.map(({ category }) => category)),
    ...growthTables(structures),
  ].join("\n\n");
}

function raiseTables(categories: number[]): string[] {
  const raisedTo = new Map<number, number>(blitzRaises.map(({ from, to }) => [from, to]));
  const perBuilding = (table: ReadonlyMap<number, number>) =>
    categories.map((category) => String(table.get(category) ?? 0));
  return [list("RAISED_TO", "u8", perBuilding(raisedTo)), list("CASTLE_FOR", "u8", perBuilding(blitzCastleFor))];
}

function buildingTables(structures: PresetDefinition["structures"]): string[] {
  const buildingCosts: CairoRow[] = [];
  const buildings = structures.buildings.map(({ category, rule }, index) => {
    if (category !== index + 1) throw new Error(`Building categories must number 1 to ${structures.buildings.length}`);
    const first_cost = buildingCosts.length;
    buildingCosts.push(...rule.simple_cost, ...rule.complex_cost);
    return {
      population_cost: rule.population_cost,
      capacity_grant: rule.capacity_grant,
      first_cost,
      simple_count: rule.simple_cost.length,
      complex_count: rule.complex_cost.length,
    };
  });
  return [table("BUILDINGS", "BuildingRow", buildings), table("BUILDING_COSTS", "ResourceAmount", buildingCosts)];
}

function opensAtLevels(structures: PresetDefinition["structures"]): string {
  const opensAt = nativePresetForId(FRONTIER_S1_PRESET_ID).board?.opensAt;
  if (!opensAt) throw new Error("The release's preset must name the castle that opens each building");
  const offBoard = structures.upgrade_limits.realm_max + 1;
  const levels = structures.buildings.map(({ category }) => {
    if (!Object.hasOwn(opensAt, category)) throw new Error(`The opens-at table has no row for building ${category}`);
    return String(opensAt[category as keyof typeof opensAt] ?? offBoard);
  });
  return list("OPENS_AT_LEVELS", "u8", levels);
}

function growthTables(structures: PresetDefinition["structures"]): string[] {
  const upgradeCosts: CairoRow[] = [];
  const upgrades = structures.upgrades.map(({ costs }) => {
    const first_cost = upgradeCosts.length;
    upgradeCosts.push(...costs);
    return { first_cost, cost_count: costs.length };
  });
  return [
    number("CAMP_LABOR_RATE", "u64", structures.camps.labor_rate),
    number("REALM_UPGRADE_MAX", "u8", structures.upgrade_limits.realm_max),
    number("VILLAGE_UPGRADE_MAX", "u8", structures.upgrade_limits.village_max),
    table("UPGRADES", "UpgradeRow", upgrades),
    table("UPGRADE_COSTS", "ResourceAmount", upgradeCosts),
  ];
}

function record(name: string, type: string, row: CairoRow, nested: Record<string, string> = {}): string {
  return `pub const ${name}: ${type} = ${struct(type, row, nested)};`;
}

function number(name: string, type: string, value: CairoValue): string {
  return `pub const ${name}: ${type} = ${scalar(name, type, value)};`;
}

function troopsModule(troops: PresetDefinition["troops"]): string {
  return record("STAMINA_TIERS", "crate::rules::StaminaTierRules", troops.stamina_tiers);
}

function blitzTroopsModule(troops: PresetDefinition["troops"]): string {
  if (!troops.army_slots) throw new Error("Blitz's release must have army slots");
  return [troopsModule(troops), record("ARMY_SLOTS", "crate::rules::ArmySlotRules", troops.army_slots)].join("\n\n");
}

function rulesModule(
  rules: PresetDefinition["rules"],
  assertPlayable: (rules: PresetDefinition["rules"]) => void,
): string {
  assertPlayable(rules);
  return Object.entries(rules)
    .filter(([field]) => !GAME_OVERRIDES.has(field) && !SWITCHES.has(field))
    .map(([field, value]) => {
      const name = field.toUpperCase();
      if (typeof value === "object") return record(name, `crate::rules::${pascalCase(field)}`, value as CairoRow);
      const type = RULE_SCALARS[field];
      if (!type) throw new Error(`Rule ${field} has no Cairo type`);
      return number(name, type, value as CairoValue);
    })
    .concat(record("SWITCHES", "crate::rules::ReleaseSwitches", releaseSwitches(rules)))
    .join("\n\n");
}

function releaseSwitches(rules: PresetDefinition["rules"]): CairoRow {
  return Object.fromEntries([...SWITCHES].map((field) => [field, (rules as Record<string, CairoValue>)[field]]));
}

function assertSwitchesPlayable(rules: PresetDefinition["rules"]): void {
  const day = Number(rules.day_unit_seconds);
  const tick = Number(rules.tick_config.armies_tick_in_seconds);
  if (Number(rules.entry_rule) !== cairoConstant("src/rules.cairo", "ENTRY_OPEN"))
    throw new Error("Season 1 entry is open: the release seats no fixed roster");
  if (
    Number(rules.mode_rules) !==
    LOGIC_MODE_RULES.reduce((mask, name) => mask | cairoConstant("src/rules.cairo", name), 0)
  )
    throw new Error(`The logic plays ${LOGIC_MODE_RULES.join(", ")} and no other mode rule`);
  if (((BigInt(String(rules.command_mask)) >> BigInt(CHOOSE_OATH)) & 1n) === 0n)
    throw new Error("The logic always offers an oath: the release must take ChooseOath");
  if (day === 0 || tick === 0 || day % tick !== 0) throw new Error("Season 1 days are whole army ticks");
}

function assertBlitzSwitches(rules: PresetDefinition["rules"]): void {
  if (Number(rules.entry_rule) !== cairoConstant("src/rules.cairo", "ENTRY_ROSTER"))
    throw new Error("Blitz seats a fixed roster: its entry is not open");
  if (Number(rules.day_unit_seconds) !== 0) throw new Error("Blitz has no day calendar: its day unit is zero");
}

function deepModule(deep: DeepRow, sizes: DeepRings, spacing: number): string {
  assertDeepPlayable(deep, spacing);
  assertDeepRingsPlayable(deep, sizes);
  const { ring_spacing, building_pay, altar_threshold, growth, beasts } = deep;
  let first = 0;
  const rows = sizes.flat().map(({ sites, ...amounts }) => {
    const row = { first, count: sites.length, ...amounts };
    first += sites.length;
    return row;
  });
  return [
    record(
      "DEEP_SETTINGS",
      "crate::deep::DeepSettings",
      { ring_spacing, growth_count: growth.length, building_pay, altar_threshold } as unknown as CairoRow,
      { building_pay: "crate::deep::DeepPay" },
    ),
    list("DEEP_GROWTH", "u32", growth.map(String)),
    list(
      "DEEP_BOWS",
      "bool",
      beasts.map(({ bow }) => String(bow)),
    ),
    table("DEEP_RINGS", "crate::deep::DeepRingRules", rows),
    list(
      "DEEP_SITES",
      "u8",
      sizes.flat().flatMap(({ sites }) => sites.map(String)),
    ),
  ].join("\n\n");
}

function raceModule(race: CairoRow): string {
  assertRacePlayable(race);
  return record("RACE_RULES", "crate::race::RaceRules", race);
}

type DeepRow = {
  ring_spacing: number;
  altar_threshold: number;
  growth: number[];
  beasts: CairoRow[];
  building_pay: CairoRow;
};
type DeepRings = NonNullable<PresetDefinition["economy"]["deep_rings"]>;

function refuseDeep(reason: string): never {
  throw new Error(`Season 1 Deep: ${reason}`);
}

function assertDeepPlayable(deep: DeepRow, spacing: number): void {
  if (deep.beasts.length !== cairoConstant("src/rules.cairo", "DEEP_KIND_COUNT")) refuseDeep("a beast for every kind");
  const { center, ring } = deep.building_pay;
  if (Number(ring) <= 0 || Number(center) < Number(ring)) refuseDeep("invalid building pay");
  if (Number(deep.altar_threshold) === 0) refuseDeep("empty Altar bar");
  const { growth } = deep;
  if (growth.length !== cairoConstant("src/rules.cairo", "DEEP_GROWTH_LIMIT")) refuseDeep("growth count");
  if (growth.some((threshold, index) => !Number.isSafeInteger(threshold) || threshold <= (growth[index - 1] ?? 0)))
    refuseDeep("growth thresholds must be positive and increasing");
  const ringSpacing = Number(deep.ring_spacing);
  if (!Number.isSafeInteger(ringSpacing) || ringSpacing <= 0) refuseDeep("invalid map settings");
  if (2 * ringSpacing * (growth.length + 3) + 2 > spacing) refuseDeep("map does not fit its region");
}

function assertDeepRingsPlayable(deep: DeepRow, sizes: DeepRings): void {
  const rule = (name: string) => cairoConstant("src/rules.cairo", name);
  const precision = rule("RESOURCE_PRECISION");
  const whole = (value: unknown) => Number(value) !== 0 && Number(value) % precision === 0;
  const paying = new Set(["DEEP_CORE", "DEEP_MINE", "DEEP_RICH_CORE", "DEEP_RICH_MINE"].map(rule));
  if (sizes.length !== deep.growth.length + 1) refuseDeep("a table for every size");
  sizes.forEach((rings, index) => {
    const size = index + 1;
    if (rings.length !== size + 4) refuseDeep("a row for every ring, the gates and the Dark");
    rings.forEach(({ guard, poison, pay, sites }, ring) => {
      const places = ring === 0 ? 1 : ring <= size ? 6 * ring : ring === size + 1 ? 6 : 0;
      if (sites.length !== places) refuseDeep(`size ${size} ring ${ring} has ${places} places`);
      if (!whole(poison)) refuseDeep("the poison is whole troops");
      if (places === 0 ? Number(guard) !== 0 : !whole(guard)) refuseDeep("a guard is whole troops, on a site");
      if (sites.some((kind) => paying.has(kind)) !== (Number(pay) !== 0)) refuseDeep("cores and mines alone are paid");
    });
  });
}

function assertPayWithinStage(economy: PresetDefinition["economy"]): void {
  const deep = economy.deep.unwrap() as unknown as DeepRow | undefined;
  const race = economy.race.unwrap() as unknown as CairoRow | undefined;
  if (deep && race && Number(deep.building_pay.center) > Number(race.stage_height))
    throw new Error("Season 1 Deep: one tick's building pay passes a race stage");
}

function assertRacePlayable(race: CairoRow): void {
  const n = (field: string) => Number(race[field]);
  const refuse = (reason: string) => {
    throw new Error(`Season 1 race: ${reason}`);
  };
  if (n("season_days") === 0 || n("season_days") % cairoConstant("src/day_schedule.cairo", "DAYS_PER_BAG") !== 0)
    refuse("whole day bags");
  if (n("stage_height") === 0) refuse("zero height stage");
  for (const field of ["clear_mist_percent", "second_wind_percent", "spoils_percent"])
    if (n(field) < 100 || n(field) > 200) refuse(`invalid ${field}`);
  if (n("pale_moon_percent") <= 0 || n("pale_moon_percent") > 100) refuse("invalid pale_moon_percent");
}

function cairoConstant(path: string, name: string): number {
  const value = readFileSync(new URL(path, world), "utf8").match(new RegExp(`pub const ${name}: u\\d+ = (\\d+);`))?.[1];
  if (value === undefined) throw new Error(`${path} defines no ${name}`);
  return Number(value);
}

function cairoVariants(path: string, name: string): string[] {
  const body = readFileSync(new URL(path, world), "utf8").match(new RegExp(`pub enum ${name} \\{([^}]*)\\}`))?.[1];
  if (body === undefined) throw new Error(`${path} defines no ${name}`);
  return [...body.matchAll(/\w+/g)].map(([variant]) => variant);
}

function pascalCase(field: string): string {
  return field.replace(/(^|_)([a-z])/g, (_match, _separator, letter: string) => letter.toUpperCase());
}

function expeditionsModule(definition: PresetDefinition): string {
  const depths: CairoRow[] = definition.settlement.depths.map((depth) => ({ ...depth, chest: { ...depth.chest } }));
  if (depths.length !== 3) throw new Error(`Season 1 has three layers to reveal, found ${depths.length}`);
  const race = definition.economy.race.unwrap() as CairoRow | undefined;
  const rings = definition.settlement.rings;
  if (!rings) throw new Error("Season 1 maps have rings: their rules are required");
  assertRingsPlayable(rings, depths.length);
  assertVeilBossPlayable(rings.veil_boss);
  assertBossPowersPlayable(rings.boss_powers, rings.veil_boss.points_limit);
  assertDeepShadowPlayable(rings.deep_shadow, rings.stragglers_per_relic);
  for (const { discovery } of rings.rules.flat())
    assertDiscoveryFits(discovery, Number(race?.clear_mist_percent ?? 100));
  return [
    "use crate::expeditions::{DepthRules, FrontierDiscoveryRules, RingRules};",
    "use crate::relics::ChestTiers;",
    table("DEPTH_RULES", "DepthRules", depths, { chest: "ChestTiers" }),
    `pub const RING_WIDTH_STEPS: u32 = ${rings.width};`,
    `pub const VEIL_BOSS_POINTS_BASE: u8 = ${rings.veil_boss.points_base};`,
    `pub const VEIL_BOSS_POINTS_LIMIT: u8 = ${rings.veil_boss.points_limit};`,
    `pub const VEIL_BOSS_TROOPS_PER_POINT: u32 = ${rings.veil_boss.troops_per_point};`,
    `pub const VEIL_BOSS_FIRST_RING_PERCENT: u8 = ${rings.veil_boss.first_ring_percent};`,
    `pub const VENOM_TROOPS_PER_POINT: u32 = ${rings.boss_powers.venom_troops};`,
    `pub const DRAIN_STAMINA_PER_POINT: u32 = ${rings.boss_powers.drain_stamina};`,
    `pub const CHARM_BPS_PER_POINT: u32 = ${rings.boss_powers.charm_bps};`,
    `pub const EXECUTION_BPS_PER_POINT: u32 = ${rings.boss_powers.execution_bps};`,
    `pub const INFERNO_BPS_PER_POINT: u32 = ${rings.boss_powers.inferno_bps};`,
    `pub const INFERNO_STEPS: u8 = ${rings.boss_powers.inferno_steps};`,
    `pub const THICK_HIDE_BPS_PER_POINT: u32 = ${rings.boss_powers.thick_hide_bps};`,
    `pub const DEEP_SHADOW_GUARDS_PERCENT: u8 = ${rings.deep_shadow.guards_percent};`,
    `pub const DEEP_SHADOW_DEAD_PERCENT: u8 = ${rings.deep_shadow.dead_percent};`,
    `pub const DEEP_SHADOW_STRAGGLER_PERCENT: u8 = ${rings.deep_shadow.straggler_percent};`,
    `pub const STRAGGLERS_PER_RELIC: u8 = ${rings.stragglers_per_relic};`,
    table("RING_RULES", "RingRules", rings.rules.flat(), { discovery: "FrontierDiscoveryRules" }),
  ].join("\n\n");
}

function settlementModule(settlement: PresetDefinition["settlement"]): string {
  const { spacing, order_aspects: orderAspects, realms, villages } = settlement;
  const startingTroops = realms.starting_troops.map((troop) => troop.activeVariant());
  assertSettlementFits(spacing, orderAspects, startingTroops, realms.realm_resources);
  assertVillagePoolComplete(villages.resource_pool);
  if (settlement.spires.isSome()) throw new Error("Season 1 places no spires: its preset names a layout");
  return [
    "use crate::resources::ResourceAmount;",
    "use crate::troops::TroopType;",
    "use crate::village::VillageResource;",
    `pub const SETTLEMENT_SPACING_STEPS: u32 = ${spacing};`,
    list("ORDER_ASPECTS", "u8", orderAspects.map(String)),
    table("REALM_GRANTS", "ResourceAmount", realms.resources),
    list(
      "STARTING_TROOPS",
      "TroopType",
      startingTroops.map((troop) => `TroopType::${troop}`),
    ),
    list("REALM_RESOURCES", "u8", realms.realm_resources.map(String)),
    `pub const VILLAGE_TROOP_DELAY_TICK_COUNT: u16 = ${villages.troop_delay_ticks};`,
    table("VILLAGE_GRANTS", "ResourceAmount", villages.resources),
    table("VILLAGE_RESOURCE_POOL", "VillageResource", villages.resource_pool),
  ].join("\n\n");
}

function blitzSettlementModule(settlement: PresetDefinition["settlement"]): string {
  const { spacing, realms, villages } = settlement;
  if (settlement.order_aspects.length !== 0 || settlement.depths.length !== 0 || settlement.rings)
    throw new Error("Blitz has no Aspects and no depths");
  const { troop, army } = startingArmy(realms);
  if (!Number.isSafeInteger(spacing) || spacing < 2 || spacing % 2)
    throw new Error("Blitz settlement spacing must be an even number of steps");
  assertRealmResources(realms.realm_resources);
  assertVillagePoolComplete(villages.resource_pool);
  return [
    "use crate::resources::ResourceAmount;",
    "use crate::troops::TroopType;",
    "use crate::village::VillageResource;",
    `pub const SETTLEMENT_SPACING_STEPS: u32 = ${spacing};`,
    table("REALM_GRANTS", "ResourceAmount", realms.resources),
    `pub const STARTING_TROOP: TroopType = TroopType::${troop};`,
    number("STARTING_ARMY", "u128", army),
    list("REALM_RESOURCES", "u8", realms.realm_resources.map(String)),
    `pub const VILLAGE_TROOP_DELAY_TICK_COUNT: u16 = ${villages.troop_delay_ticks};`,
    table("VILLAGE_GRANTS", "ResourceAmount", villages.resources),
    table("VILLAGE_RESOURCE_POOL", "VillageResource", villages.resource_pool),
  ].join("\n\n");
}

function startingArmy(realms: PresetDefinition["settlement"]["realms"]): { troop: string; army: CairoScalar } {
  const troops = realms.starting_troops.map((troop) => troop.activeVariant());
  const grants = realms.resources.filter(({ resource_type }) => isTroopResource(resource_type));
  if (troops.length !== 1 || grants.length !== 1)
    throw new Error("Every Blitz player starts with one army of the same troops");
  return { troop: troops[0]!, army: grants[0]!.amount };
}

const isTroopResource = (resource: number): boolean => resource >= 26 && resource <= 34;

function assertSettlementFits(
  spacing: number,
  orderAspects: number[],
  troops: string[],
  realmResources: number[],
): void {
  if (!Number.isSafeInteger(spacing) || spacing < 16 || spacing % 2)
    throw new Error("Season 1 settlement spacing must be an even number of at least 16");
  if (spacing * cairoConstant("src/realms.cairo", "CANONICAL_REALM_COUNT") >= 0x7fffffff)
    throw new Error("Season 1 settlement spacing exhausts the map");
  if (orderAspects.length !== 16) throw new Error("Season 1 Aspects need every Order");
  for (const aspect of [1, 2, 3, 4])
    if (orderAspects.filter((held) => held === aspect).length !== 4)
      throw new Error(`Season 1 Aspect ${aspect} needs four Orders`);
  if (troops.length !== 17) throw new Error("Season 1 names one starting troop type per biome");
  assertRealmResources(realmResources);
}

function assertRealmResources(realmResources: number[]): void {
  if (realmResources.length > 16) throw new Error("Realm resources exceed packed capacity");
  if (realmResources.some((resource) => resource < 1 || resource > 58))
    throw new Error("The release names an invalid realm resource");
}

function assertVillagePoolComplete(pool: Array<{ resource_type: number; weight: number | bigint }>): void {
  if (pool.length !== 22) throw new Error("The village resource pool is incomplete");
  if (pool.some(({ resource_type, weight }) => resource_type < 1 || resource_type > 22 || weight <= 0))
    throw new Error("The village resource pool holds an invalid outcome");
  if (new Set(pool.map(({ resource_type }) => resource_type)).size !== pool.length)
    throw new Error("The village resource pool repeats an outcome");
}

type Rings = NonNullable<PresetDefinition["settlement"]["rings"]>;

function assertRingsPlayable(rings: Rings, layers: number): void {
  if (!Number.isSafeInteger(rings.width) || rings.width < 1) throw new Error("Season 1 rings need a width");
  if (rings.rules.length !== layers) throw new Error("Each expedition layer needs its ring rules");
  rings.rules.forEach((guards, layer) => {
    const refuse = (reason: string) => {
      throw new Error(`Season 1 layer ${layer} rings: ${reason}`);
    };
    if (guards.length !== 4) refuse("three rings and the Dark each need a guard");
    if (guards.some(({ troops }, ring) => ring > 0 && troops <= guards[ring - 1]!.troops))
      refuse("each ring's guard must be larger than the one inside it");
    if (guards.some(({ spread_percent }) => spread_percent >= 100)) refuse("a spread must stay under 100 percent");
    if (guards.some(({ growth_percent }, ring) => growth_percent !== 0 && ring < 3)) refuse("only the Dark grows");
    if (guards.some(({ reveal_percent }) => reveal_percent > 100)) refuse("an empty tile pays more than the army");
  });
}

function assertVeilBossPlayable(boss: Rings["veil_boss"]): void {
  if (Object.values(boss).some((number) => !Number.isSafeInteger(number) || number < 1))
    throw new Error("The Veil boss needs whole numbers above zero");
  if (boss.points_limit < boss.points_base || boss.points_limit > 255)
    throw new Error("The Veil boss's last points must lie between its first points and 255");
  if (boss.first_ring_percent > 100) throw new Error("A first-ring beast adds no more than its own troops");
}

function assertBossPowersPlayable(powers: Rings["boss_powers"], pointsLimit: number): void {
  if (Object.values(powers).some((number) => !Number.isSafeInteger(number) || number < 1 || number > 65_535))
    throw new Error("A boss power's numbers are whole hundredths of a percent, above zero");
  if (powers.inferno_steps > 255) throw new Error("Inferno grows for at most 255 hits");
  for (const share of [powers.charm_bps, powers.execution_bps, powers.thick_hide_bps])
    if (share * pointsLimit > 10_000)
      throw new Error("A boss power's share at the last points must stay within 100 percent");
}

function assertDeepShadowPlayable(shadow: Rings["deep_shadow"], stragglersPerRelic: number): void {
  if ([...Object.values(shadow), stragglersPerRelic].some((n) => !Number.isSafeInteger(n) || n < 0 || n > 255))
    throw new Error("The Deep Shadow's numbers must be whole and lie between 0 and 255");
  if (shadow.guards_percent < 1) throw new Error("The Deep Shadow must stand with at least one troop at dawn");
  if (stragglersPerRelic < 1) throw new Error("A relic falls from one straggler in at least one");
}

function assertDiscoveryFits(rules: CairoRow, clearMistPercent: number): void {
  const bps = (field: string) => Number(rules[field]);
  const weights = ["herd_bps", "band_bps", "camp_bps", "rift_bps", "shrine_bps", "well_bps"].map(bps);
  if (weights.some((weight) => !Number.isSafeInteger(weight) || weight < 0 || weight > 10_000))
    throw new Error("Season 1 discovery weights must lie between 0 and 10,000 basis points");
  const floor = bps("empty_reveal_limit");
  if (!Number.isInteger(floor) || floor < 1 || floor > 255)
    throw new Error("Season 1 discovery needs an empty-reveal floor of 1 to 255");
  if (bps("herd_bps") + bps("band_bps") + bps("camp_bps") + bps("rift_bps") === 0)
    throw new Error("Season 1 discovery floor finds no guarded site");
  const widest = Math.max(bps("shrine_bps") + bps("well_bps"), bps("camp_bps"), bps("rift_bps"));
  const finds = weights.reduce((sum, weight) => sum + weight, 0) + widest;
  if (finds * clearMistPercent > 1_000_000)
    throw new Error("Season 1 discovery under Clear Mist exceeds one hundred percent");
}

function questsModule(quests: QuestRules): string {
  assertQuestsPlayable(quests);
  return [
    numbers("BASE_COUNTS", "u32", quests.base_counts),
    number("LABOR_AMOUNT", "u128", quests.labor),
    number("ESSENCE_AMOUNT", "u128", quests.essence),
    number("BONUS_PERCENT", "u16", quests.bonus_percent),
  ].join("\n\n");
}

function achievementNames(): string[] {
  const glory = nativePresetForId(FRONTIER_S1_PRESET_ID).glory;
  if (!glory) throw new Error("The release's preset must have Glory");
  return Object.keys(glory.achievements);
}

function gloryModule(glory: GloryRules, names: string[]): string {
  assertAchievementsNumbered(names);
  return [
    numbers("GLORY_BY_STEPS", "u32", glory.glory_by_steps),
    number("QUEST_RENOWN_PERCENT", "u8", glory.quest_renown_percent),
    number("RENOWN_QUEST_LIMIT", "u16", glory.renown_quest_limit),
    number("GARDEN_PLACE_KINDS", "u8", glory.garden_place_kinds),
    number("TACTICIAN_FOE_PERCENT", "u8", glory.tactician_foe_percent),
    number("TACTICIAN_LOSS_PERCENT", "u8", glory.tactician_loss_percent),
    number("RAIDER_HELD_TICKS_MIN", "u64", glory.raider_held_ticks),
    number("WARLORD_TROOPS_PER_REALM", "u128", glory.warlord_troops_per_realm),
    numbers("ACHIEVEMENT_STEPS", "u128", glory.achievement_steps),
  ].join("\n\n");
}

function assertAchievementsNumbered(names: string[]): void {
  names.forEach((name, index) => {
    const constant = name.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase();
    if (cairoConstant("src/achievements.cairo", constant) !== index + 1)
      throw new Error(`Season 1 achievements: ${name} is not number ${index + 1} in src/achievements.cairo`);
  });
}

function quietDays(): number {
  const banes = nativePresetForId(FRONTIER_S1_PRESET_ID).banes;
  if (!banes) throw new Error("The release's preset must have world banes");
  return banes.quietDays;
}

function banesModule(banes: BaneRules, quietDays: number): string {
  assertBanesPlayable(banes, quietDays);
  return [
    number("QUIET_DAY_COUNT", "u64", quietDays),
    number("CHANCE_STEP_PERCENT", "u16", banes.chance_step),
    number("QUORUM_PERCENT", "u16", banes.quorum_percent),
    number("BEAST_PERCENT", "u16", banes.beast_percent),
    number("STAMINA_PERCENT", "u16", banes.stamina_percent),
    number("PRODUCTION_PERCENT", "u16", banes.production_percent),
    numbers("QUEST_COUNTS", "u128", banes.quest_counts),
  ].join("\n\n");
}

function assertQuestsPlayable(quests: QuestRules): void {
  const refuse = (reason: string) => {
    throw new Error(`Season 1 quests: ${reason}`);
  };
  if (quests.base_counts.length !== cairoConstant("src/quests.cairo", "QUEST_COUNT") * 4)
    refuse("four Realm levels of targets for each quest");
  if (quests.base_counts.some((count) => Number(count) === 0)) refuse("empty quest target");
  const labor = BigInt(quests.labor);
  const essence = BigInt(quests.essence);
  if (labor === 0n || essence === 0n) refuse("empty quest reward");
  const realmBonus = cairoConstant("src/quests.cairo", "REALM_BONUS_PERCENT");
  if (realmBonus < 100) refuse("the bonus reduces the reward");
  if (Number(quests.bonus_percent) < realmBonus) refuse("a Realm pays more than the highest bonus");
  const largest = ((1n << 128n) - 1n) / BigInt(cairoConstant("src/rules.cairo", "RESOURCE_PRECISION"));
  const most = (amount: bigint) => (amount * 8n * BigInt(quests.bonus_percent)) / 100n;
  if (most(labor) > largest || most(essence) > largest) refuse("the reward exceeds a resource amount");
}

function assertBanesPlayable(banes: BaneRules, quietDays: number): void {
  const percent = (field: Exclude<keyof BaneRules, "quest_counts">) => Number(banes[field]);
  const within = (value: number) => value > 0 && value <= 100;
  const refuse = (reason: string) => {
    throw new Error(`Season 1 banes: ${reason}`);
  };
  if (!within(percent("chance_step")) || !within(percent("quorum_percent"))) refuse("invalid chance or quorum");
  if (!Number.isSafeInteger(quietDays) || quietDays < 0) refuse("invalid quiet days");
  if (percent("beast_percent") < 100) refuse("a world bane weakens beasts");
  if (!within(percent("stamina_percent")) || !within(percent("production_percent"))) refuse("invalid rate");
  if (banes.quest_counts.length !== 12 || banes.quest_counts.some((count) => Number(count) === 0))
    refuse("four Realm levels of quest targets for each bane");
}

function present<T>(option: { unwrap(): unknown }, group: string): T {
  const value = option.unwrap();
  if (value === undefined) throw new Error(`The release's preset must have ${group}`);
  return value as T;
}

function numbers(name: string, type: string, values: CairoValue[]): string {
  return `pub const ${name}: [${type}; ${values.length}] = [${values.map((value) => scalar(name, type, value)).join(", ")}];`;
}

function table(name: string, type: string, rows: CairoRow[], nested: Record<string, string> = {}): string {
  return `pub const ${name}: [${type}; ${rows.length}] = [${rows.map((row) => struct(type, row, nested)).join(", ")}];`;
}

function list(name: string, type: string, values: string[]): string {
  return `pub const ${name}: [${type}; ${values.length}] = [${values.join(", ")}];`;
}

function struct(type: string, row: CairoRow, nested: Record<string, string> = {}): string {
  return `${type} { ${Object.entries(row)
    .map(([field, value]) => {
      const inner = nested[field];
      return `${field}: ${inner ? struct(inner, value as unknown as CairoRow) : scalar(type, field, value)}`;
    })
    .join(", ")} }`;
}

function scalar(type: string, field: string, value: CairoValue): string {
  if (typeof value === "object") throw new Error(`${type}.${field} is a struct with no Cairo type named for it`);
  if (typeof value === "boolean") return String(value);
  if (typeof value === "bigint" || (typeof value === "number" && Number.isSafeInteger(value))) return String(value);
  if (typeof value === "string" && /^(0x[0-9a-f]+|[0-9]+)$/i.test(value)) return value;
  throw new Error(`${type}.${field} is not a whole number: ${String(value)}`);
}

if (import.meta.main) writeRelease({ frontier: seasonOneReleaseDefinition(), blitz: blitzReleaseDefinition() });

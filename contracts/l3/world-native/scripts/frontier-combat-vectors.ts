import { readFileSync, writeFileSync } from "node:fs";
import { buildNativePreset } from "../../../../config/deployer/clean/config/native-preset";
import { loadNativePresetConfiguration } from "../../../../config/deployer/clean/registrar/native-preset";
import { FRONTIER_S1_PRESET_ID } from "../../../../config/source/common/native-preset-modes";
import { nativeRingConstants } from "../schema/balance.gen";
import { VEIL_BOSS_KINDS } from "../../../../packages/core/src/utils/veil-boss";

const fixture = new URL("../tests/fixtures/frontier-combat-v4.txt", import.meta.url);
const FIGHT_PAIRS = 100;
const AMBUSH_PAIRS = 10;
const NO_POWER = [0, 0, 0, 0, 0];
const POWERS_A_SIDE = VEIL_BOSS_KINDS.length + 1;
const POWER_PAIRS = POWERS_A_SIDE * POWERS_A_SIDE;
const [KNIGHT, ARCHER] = [0, 2];
const NO_BOSS = 0;
const EXACT_KILLS = [
  { attacker: ARCHER, troops: 3_750, bladePercent: 0, defender: KNIGHT, foes: 1_000, boss: NO_BOSS },
  { attacker: KNIGHT, troops: 1_000, bladePercent: 0, defender: ARCHER, foes: 3_750, boss: NO_BOSS },
  { attacker: ARCHER, troops: 3_075, bladePercent: 10, defender: KNIGHT, foes: 902, boss: NO_BOSS },
  { attacker: ARCHER, troops: 37_500, bladePercent: 0, defender: KNIGHT, foes: 10_000, boss: bossNumber("Hydra") },
  { attacker: ARCHER, troops: 41_250, bladePercent: 0, defender: KNIGHT, foes: 10_000, boss: bossNumber("Ammit") },
  { attacker: ARCHER, troops: 25_000, bladePercent: 50, defender: KNIGHT, foes: 10_000, boss: bossNumber("Wyvern") },
  { attacker: ARCHER, troops: 60_000, bladePercent: 0, defender: KNIGHT, foes: 16_000, boss: bossNumber("Hydra") },
  { attacker: ARCHER, troops: 60_000, bladePercent: 50, defender: KNIGHT, foes: 24_000, boss: bossNumber("Wyvern") },
];
const EXCHANGES = (FIGHT_PAIRS + AMBUSH_PAIRS + POWER_PAIRS + EXACT_KILLS.length) * 2;
const INPUT_FELTS = 32;
const OUTCOME_FELTS = 10;
const RECORD_FELTS = INPUT_FELTS + OUTCOME_FELTS;
const staminaFields = [
  "stamina_gain_per_tick",
  "stamina_initial",
  "stamina_bonus_value",
  "stamina_knight_max",
  "stamina_paladin_max",
  "stamina_archer_max",
  "stamina_attack_req",
  "stamina_defense_req",
  "stamina_explore_stamina_cost",
  "stamina_travel_stamina_cost",
  "stamina_explore_wheat_cost",
  "stamina_explore_fish_cost",
  "stamina_travel_wheat_cost",
  "stamina_travel_fish_cost",
  "damage_stamina_refund",
  "capture_stamina_refund",
] as const;

type Felt = number | bigint;

function bossNumber(kind: (typeof VEIL_BOSS_KINDS)[number]): number {
  return VEIL_BOSS_KINDS.indexOf(kind) + 1;
}

const shieldOf = (boss: number, troops: number, points: number): bigint =>
  boss === bossNumber("Ammit")
    ? BigInt(Math.floor((troops * points * nativeRingConstants.THICK_HIDE_BPS_PER_POINT) / 10_000)) * 1_000_000_000n
    : 0n;

const BIOMES = [1, 4, 7, 11, 17];
const POINTS = { base: 10, limit: 30 };

function buildInputs(): string {
  const { rules } = buildNativePreset(
    loadNativePresetConfiguration("madara.frontier", FRONTIER_S1_PRESET_ID),
    FRONTIER_S1_PRESET_ID,
  );
  const header = [
    4,
    EXCHANGES,
    ...Object.values(rules.troop_damage_config),
    ...staminaFields.map((field) => Number(rules.troop_stamina_config[field])),
    rules.tick_config.armies_tick_in_seconds,
  ];
  const lines = [header.join("\n")];
  let seed = 20260925;
  const draw = (limit: number) => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) % limit;
  };
  const stamina = rules.troop_stamina_config;
  const fullStamina = [stamina.stamina_knight_max, stamina.stamina_paladin_max, stamina.stamina_archer_max].map(Number);
  const tick = 100;
  const timestamp = tick * rules.tick_config.armies_tick_in_seconds;
  const record = (pair: number, ambush: boolean, siteGuard: number, attacker: Felt[], defender: Felt[]) => {
    for (const alt of [0, 1]) {
      const situation = [pair * 2 + alt, alt, BIOMES[pair % BIOMES.length]!, timestamp, tick, 0, siteGuard];
      const outcome = Array<Felt>(OUTCOME_FELTS).fill(0);
      lines.push([...situation, Number(ambush), ...attacker, ...defender, ...outcome].join("\n"));
    }
  };
  for (let pair = 0; pair < FIGHT_PAIRS + AMBUSH_PAIRS; pair++) {
    const ambush = pair >= FIGHT_PAIRS;
    const attacker = [
      ambush ? (pair % 2) * 2 : 0,
      ambush ? 0 : pair % 3,
      BigInt(1 + draw(30_000)) * 1_000_000_000n,
      ambush ? 0 : fullStamina[0]!,
      tick,
      ambush ? 0 : (pair % 5) * 10,
      ...NO_POWER,
      1,
    ];
    const defenderCategory = Math.floor(pair / 18) % 3;
    const defender = [
      defenderCategory,
      Math.floor(pair / 3) % 3,
      BigInt(1 + draw(30_000)) * 1_000_000_000n,
      draw(fullStamina[defenderCategory]! + 1),
      tick,
      0,
      ...NO_POWER,
      0,
    ];
    record(pair, ambush, ambush ? 0 : Math.floor(pair / 9) % 2, attacker, defender);
  }
  const empowered = (category: number, kind: number, army: number): Felt[] => {
    const troops = 1 + draw(30_000);
    const points = POINTS.base + draw(POINTS.limit - POINTS.base + 1);
    const shield = shieldOf(kind, troops, points);
    const hits = VEIL_BOSS_KINDS[kind - 1] === "Wyvern" ? draw(4) : 0;
    const charm = 0;
    const cost = Number(rules.troop_stamina_config.stamina_attack_req);
    const stamina = cost + draw(fullStamina[category]! - cost + 1);
    const held = [category, 0, BigInt(troops) * 1_000_000_000n, stamina, tick, 0];
    return [...held, kind, kind && points, charm, shield, hits, army];
  };
  for (let index = 0; index < POWER_PAIRS; index++) {
    const attacker = empowered((index % 2) * 2, index % POWERS_A_SIDE, 1);
    const defender = empowered(draw(2) * 2, Math.floor(index / POWERS_A_SIDE), draw(2));
    record(FIGHT_PAIRS + AMBUSH_PAIRS + index, false, 0, attacker, defender);
  }
  for (const [index, kill] of EXACT_KILLS.entries()) {
    const side = (category: number, troops: number, bladePercent: number): Felt[] => [
      ...[category, 0, BigInt(troops) * 1_000_000_000n, fullStamina[category]!, tick, bladePercent],
    ];
    const points = kill.boss === NO_BOSS ? 0 : kill.foes / nativeRingConstants.VEIL_BOSS_TROOPS_PER_POINT;
    const power = [kill.boss, points, 0, shieldOf(kill.boss, kill.foes, points), 0, 0];
    record(
      FIGHT_PAIRS + AMBUSH_PAIRS + POWER_PAIRS + index,
      false,
      0,
      [...side(kill.attacker, kill.troops, kill.bladePercent), ...NO_POWER, 1],
      [...side(kill.defender, kill.foes, 0), ...power],
    );
  }
  return lines.join("\n") + "\n";
}

function recordOutcomes(logPath: string): void {
  const fields = readFileSync(fixture, "utf8").trim().split(/\s+/);
  const headerLength = 2 + 5 + staminaFields.length + 1;
  const records = [...readFileSync(logPath, "utf8").matchAll(/FRONTIER_EXCHANGE ((?:\d+ ?){11})/g)];
  if (records.length !== EXCHANGES || fields.length !== headerLength + EXCHANGES * RECORD_FELTS) {
    throw new Error(`Expected exactly ${EXCHANGES} contract outcomes`);
  }
  for (const [index, record] of records.entries()) {
    const [id, ...outcome] = record[1]!.trim().split(" ");
    if (Number(id) !== index || outcome.length !== OUTCOME_FELTS)
      throw new Error("Contract outcomes are not in case order");
    const start = headerLength + index * RECORD_FELTS;
    if (Number(fields[start]) !== index) throw new Error("Unexpected combat input layout");
    fields.splice(start + INPUT_FELTS, OUTCOME_FELTS, ...outcome);
  }
  writeFileSync(fixture, fields.join("\n") + "\n");
}

const [operation, logPath] = process.argv.slice(2);
if (operation === "inputs") writeFileSync(fixture, buildInputs());
else if (operation === "record" && logPath) recordOutcomes(logPath);
else throw new Error("Use: bun scripts/frontier-combat-vectors.ts inputs | record <snforge-recording.log>");

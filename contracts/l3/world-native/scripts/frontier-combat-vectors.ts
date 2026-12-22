import { readFileSync, writeFileSync } from "node:fs";
import { buildNativePreset } from "../../../../config/deployer/clean/config/native-preset";
import { loadNativePresetConfiguration } from "../../../../config/deployer/clean/registrar/native-preset";
import { FRONTIER_PRESET_ID } from "../../../../config/source/common/native-preset-modes";
import { VEIL_BOSS_KINDS } from "../../../../packages/core/src/utils/veil-boss";

const fixture = new URL("../tests/fixtures/frontier-combat-v4.txt", import.meta.url);
const FIGHT_PAIRS = 100;
const AMBUSH_PAIRS = 10;
const NO_POWER = [0, 0, 0, 0, 0];
const POWERS_A_SIDE = VEIL_BOSS_KINDS.length + 1;
const POWER_PAIRS = POWERS_A_SIDE * POWERS_A_SIDE;
const EXCHANGES = (FIGHT_PAIRS + AMBUSH_PAIRS + POWER_PAIRS) * 2;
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

const BIOMES = [1, 4, 7, 11, 17];
const POINTS = { base: 10, limit: 30 };

function buildInputs(): string {
  const { rules } = buildNativePreset(
    loadNativePresetConfiguration("madara.frontier", FRONTIER_PRESET_ID),
    FRONTIER_PRESET_ID,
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
    const shield = VEIL_BOSS_KINDS[kind - 1] === "Ammit" ? Math.floor((troops * points) / 100) : 0;
    const hits = VEIL_BOSS_KINDS[kind - 1] === "Wyvern" ? draw(4) : 0;
    const charm = draw(2) * draw(POINTS.limit + 1);
    const stamina = 30 + draw(fullStamina[category]! - 29);
    const held = [category, 0, BigInt(troops) * 1_000_000_000n, stamina, tick, 0];
    return [...held, kind, kind && points, charm, BigInt(shield) * 1_000_000_000n, hits, army];
  };
  for (let index = 0; index < POWER_PAIRS; index++) {
    const attacker = empowered((index % 2) * 2, index % POWERS_A_SIDE, 1);
    const defender = empowered(draw(2) * 2, Math.floor(index / POWERS_A_SIDE), draw(2));
    record(FIGHT_PAIRS + AMBUSH_PAIRS + index, false, 0, attacker, defender);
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

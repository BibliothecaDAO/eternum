import { getProducedResource, TROOP_TYPES, TroopType } from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { nativeResearchConstants as research } from "../../../../contracts/l3/world-native/schema/balance.gen";

export const RESEARCH_ROWS = Object.entries(research)
  .filter(([name]) => name.endsWith("_RESEARCH"))
  .map(([, row]) => row);

export function researchLevel(
  store: Pick<NativeFactStore, "requireOrAbsent">,
  gameId: number,
  structureId: number | bigint,
  row: number,
): number | undefined {
  return store.requireOrAbsent("RealmResearch", { game_id: gameId, structure_id: structureId, row }).known?.level;
}

export interface ResearchRow {
  row: number;
  lastLevel: number | undefined;
  opensAt: (level: number) => number;
  essence: (level: number) => bigint;
}

type ResearchRules = Pick<NativeRows["ResearchRules"], "first_essence" | "rows">;

const WHOLE_BPS = 10_000n;

export function researchRow({ first_essence, rows }: ResearchRules, increaseBps: number, row: number): ResearchRow {
  const rule = rows.find((candidate) => candidate.row === row);
  if (!rule) throw new Error(`The game's rules hold no research row ${row}`);
  const opensAt = (level: number) => (rule.ladder ? rule.opens_at : rule.opens_at + level - 1);
  const essence = (level: number) => {
    const first = first_essence[opensAt(level)];
    if (first === undefined) throw new Error(`No castle opens level ${level} of research row ${row}`);
    const step = BigInt(level - 1);
    return rule.ladder ? first + step * step * ((first * BigInt(increaseBps)) / WHOLE_BPS) : first;
  };
  return { row, lastLevel: rule.last_level === 0 ? undefined : rule.last_level, opensAt, essence };
}

export function readResearchRow(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  row: number,
): ResearchRow | undefined {
  const rules = store.get("ResearchRules", { game_id: gameId });
  const slice = store.get("SliceRules", { game_id: gameId });
  return rules && slice && researchRow(rules, slice.building_config.base_cost_percent_increase, row);
}

export function nextResearchLevel({ lastLevel }: Pick<ResearchRow, "lastLevel">, level: number): number | undefined {
  return lastLevel !== undefined && level >= lastLevel ? undefined : level + 1;
}

export function reachableDepth(
  store: Pick<NativeFactStore, "requireOrAbsent">,
  gameId: number,
  structureId: number | bigint,
): 0 | 3 | undefined {
  const lore = researchLevel(store, gameId, structureId, research.LORE_RESEARCH);
  if (lore === undefined) return undefined;
  return lore >= research.LORE_SPIRES ? 3 : 0;
}

const outputResearch: Readonly<Partial<Record<number, number>>> = {
  [research.FARM]: research.FIELDS_RESEARCH,
  [research.WORKSHOP]: research.TOOLS_RESEARCH,
  [research.BARRACKS]: research.CONSCRIPTION_RESEARCH,
  [research.RANGE]: research.CONSCRIPTION_RESEARCH,
  [research.SCOUTS_LODGE]: research.CONSCRIPTION_RESEARCH,
};

export const outputResearchOf = (category: number): number | undefined => outputResearch[category];

export function buildingOutputLevel(
  store: Pick<NativeFactStore, "requireOrAbsent">,
  gameId: number,
  structureId: number | bigint,
  category: number,
): number | undefined {
  const row = outputResearchOf(category);
  return row === undefined ? 0 : researchLevel(store, gameId, structureId, row);
}

const doctrineKinds: Readonly<Partial<Record<number, number>>> = {
  [research.BARRACKS]: research.DOCTRINE_KNIGHTS,
  [research.RANGE]: research.DOCTRINE_ARCHERS,
  [research.SCOUTS_LODGE]: research.DOCTRINE_SCOUTS,
};

const NO_TROOP = 0;
const doctrineTroops: Readonly<Record<TroopType, number>> = {
  [TroopType.Knight]: research.DOCTRINE_KNIGHTS,
  [TroopType.Archer]: research.DOCTRINE_ARCHERS,
  [TroopType.Paladin]: research.DOCTRINE_SCOUTS,
};

export const doctrineTroopCode = (troop: TroopType | null): number =>
  troop === null ? NO_TROOP : doctrineTroops[troop];

export function doctrineTroopOf(
  store: Pick<NativeFactStore, "requireOrAbsent">,
  gameId: number,
  structureId: number | bigint,
): TroopType | null {
  const raised = researchLevel(store, gameId, structureId, research.DOCTRINE_KIND);
  return TROOP_TYPES.find((troop) => doctrineTroops[troop] === raised) ?? null;
}

export function doctrineBpsOf(
  store: Pick<NativeFactStore, "requireOrAbsent" | "require">,
  gameId: number,
  structureId: number | bigint,
  resource: number,
): number | undefined {
  const maker = Object.keys(doctrineKinds).find((category) => getProducedResource(Number(category)) === resource);
  return maker === undefined ? 0 : doctrineBps(store, gameId, structureId, Number(maker));
}

export function doctrineBps(
  store: Pick<NativeFactStore, "requireOrAbsent" | "require">,
  gameId: number,
  structureId: number | bigint,
  category: number,
): number | undefined {
  const raised = doctrineKinds[category];
  if (raised === undefined) return 0;
  const kind = researchLevel(store, gameId, structureId, research.DOCTRINE_KIND);
  const level = researchLevel(store, gameId, structureId, research.DOCTRINE_RESEARCH);
  if (kind === undefined || level === undefined) return undefined;
  return kind === raised ? level * store.require("ResearchRules", { game_id: gameId }).doctrine_step_bps : 0;
}

const BUILDING_MODEL_TIERS = 5;

export function buildingTypeTier(
  store: Pick<NativeFactStore, "requireOrAbsent">,
  gameId: number,
  structureId: number | bigint,
  category: number,
): number {
  const level = buildingOutputLevel(store, gameId, structureId, category) ?? 0;
  return Math.min(BUILDING_MODEL_TIERS, Math.max(1, level));
}

export const oathSlotsAt = (level: number): number => research.OATH_SLOTS_FIRST + level;

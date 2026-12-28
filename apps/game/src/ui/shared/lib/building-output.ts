import { type PlacesAround, placeShare, readPlaceRules } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { BuildingType, getProducedResource, RESOURCE_PRECISION, StructureType } from "@bibliothecadao/types";

/** What one building of a producing type adds, in whole units a second: its base, and its total with its research. */
type BuildingOutput = { base: number; total: number; perPlay: readonly { place: BuildingType; rate: number }[] };

type BoardBonuses = { level: number; around: readonly PlacesAround[] };

const WHOLE_BPS = 10_000n;

export const buildingOutput = (
  store: Pick<NativeFactStore, "get" | "require">,
  structure: Pick<NativeRows["Structure"], "game_id" | "base">,
  category: BuildingType,
  bonuses: BoardBonuses | null,
): BuildingOutput => {
  const resource = getProducedResource(category);
  if (resource === undefined) throw new Error(`Building ${category} produces nothing`);
  const gameId = structure.game_id;
  if (bonuses === null) {
    const rule = store.require("ResourceRule", { game_id: gameId, resource_type: resource });
    const rate = Number(Number(structure.base.category) === StructureType.Realm ? rule.realm_rate : rule.village_rate);
    return { base: rate / RESOURCE_PRECISION, total: rate / RESOURCE_PRECISION, perPlay: [] };
  }
  const board = store.require("BoardRules", { game_id: gameId });
  const base =
    category === BuildingType.ResourceLabor
      ? board.workshop_rate
      : store.require("ResourceRule", { game_id: gameId, resource_type: resource }).realm_rate;
  const { gains } = store.require("NatureRules", { game_id: gameId });
  const share = (bps: number) => (base * BigInt(bps)) / WHOLE_BPS;
  const rules = readPlaceRules(store, gameId);
  const helping = bonuses.around.map((around) => ({
    place: around.place,
    ...placeShare(gains, rules, category, around),
  }));
  const fromPlaces = helping.reduce((sum, { bps }) => sum + share(bps), 0n);
  const total = base + share(bonuses.level * board.output_step_bps) + fromPlaces;
  return {
    base: Number(base) / RESOURCE_PRECISION,
    total: Number(total) / RESOURCE_PRECISION,
    perPlay: helping.map(({ place, playBps }) => ({ place, rate: Number(share(playBps)) / RESOURCE_PRECISION })),
  };
};

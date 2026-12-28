import { isPlace, placesGain, type PlaceRules } from "@bibliothecadao/eternum";
import { nativeResearchConstants as neighbours } from "@bibliothecadao/eternum/game-client";
import {
  type BuildingType,
  buildingName,
  formatPercent,
  FRONTIER_BUILDING_TYPES,
  getProducedResource,
} from "@bibliothecadao/types";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "../../../design-system/kit/words";
import { buildingIcon } from "./building-names";

export interface Taste {
  name: string;
  icon?: IconMeaning;
}

export interface PlaceTastes {
  likes: Taste[];
  dislikes: Taste[];
}

const producerCount = FRONTIER_BUILDING_TYPES.filter((category) => getProducedResource(category) !== undefined).length;

export const formatBps = (bps: number): string => formatPercent(bps / 10_000, { signed: true });

export const placeGainLine = (rules: PlaceRules, place: BuildingType): string | undefined => {
  const raised = rules.gains.filter((gain) => gain.place === place);
  const [first] = raised;
  if (first === undefined) return undefined;
  if (raised.some(({ gain_bps }) => gain_bps !== first.gain_bps))
    throw new Error(`Place ${place} raises its buildings by different shares`);
  const targets =
    raised.length === producerCount
      ? [words.productionBuilding]
      : raised.map(({ building }) => buildingName(building, true));
  const far = placesGain(rules, { near: [], far: [first.gain_bps] });
  return words.raisesBeside(formatBps(first.gain_bps), targets, far > 0 ? formatBps(far) : undefined);
};

export const placeTastes = (rules: PlaceRules, place: BuildingType): PlaceTastes | undefined => {
  if (!isPlace(rules, place)) return undefined;
  const named = (liked: boolean) =>
    rules.likings
      .filter((row) => row.place === place && row.liked === liked)
      .map((row) => neighbourTaste(row.neighbour));
  return { likes: named(true), dislikes: named(false) };
};

const neighbourTaste = (neighbour: number): Taste => {
  if (neighbour === neighbours.CASTLE_NEIGHBOUR) return { name: words.places.castle, icon: "realm" };
  if (neighbour === neighbours.EDGE_NEIGHBOUR) return { name: words.places.outerWall };
  return { name: buildingName(neighbour, true), icon: buildingIcon(neighbour) };
};

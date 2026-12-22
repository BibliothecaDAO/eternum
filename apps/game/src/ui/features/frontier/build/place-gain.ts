import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { type BuildingType, buildingName, FRONTIER_BUILDING_TYPES, getProducedResource } from "@bibliothecadao/types";
import { words } from "../../../design-system/kit/words";

type NatureGains = NativeRows["NatureRules"]["gains"];

const producerCount = FRONTIER_BUILDING_TYPES.filter((category) => getProducedResource(category) !== undefined).length;

export const placeGainLine = (gains: NatureGains, place: BuildingType): string | undefined => {
  const raised = gains.filter((gain) => gain.place === place);
  const [first] = raised;
  if (first === undefined) return undefined;
  if (raised.some(({ gain_bps }) => gain_bps !== first.gain_bps))
    throw new Error(`Place ${place} raises its buildings by different shares`);
  const targets =
    raised.length === producerCount
      ? [words.productionBuilding]
      : raised.map(({ building }) => buildingName(building, true));
  return words.raisesBeside(`${first.gain_bps / 100}%`, targets);
};

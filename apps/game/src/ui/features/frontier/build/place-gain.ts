import { isPlace, placesGain, type PlaceRules } from "@bibliothecadao/eternum";
import {
  BuildingType,
  buildingName,
  formatPercent,
  FRONTIER_BUILDING_TYPES,
  getProducedResource,
} from "@bibliothecadao/types";
import { words } from "../../../design-system/kit/words";

const producerCount = FRONTIER_BUILDING_TYPES.filter((category) => getProducedResource(category) !== undefined).length;

export const formatBps = (bps: number): string => formatPercent(bps / 10_000, { signed: true });

export const placeGainLine = (
  rules: Pick<PlaceRules, "gains" | "far_bps" | "copy_bps">,
  place: BuildingType,
): string | undefined => {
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

export const facesASide = (rules: PlaceRules, category: BuildingType): boolean =>
  category === BuildingType.Tavern || !isPlace(rules, category);

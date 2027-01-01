import { isPlace, type PlaceRules } from "@bibliothecadao/eternum";
import { BuildingType, buildingName, formatPercent } from "@bibliothecadao/types";
import { words } from "../../../design-system/kit/words";

export const formatBps = (bps: number): string => formatPercent(bps / 10_000, { signed: true });

export const petGainRange = ({ petBps }: PlaceRules) =>
  [...new Set(petBps)]
    .sort((a, b) => a - b)
    .map(formatBps)
    .join(" / ");

export const placeGainLine = (rules: PlaceRules, place: BuildingType): string | undefined => {
  if (place === BuildingType.Pasture) return words.places.housed(petGainRange(rules), rules.rooms);
  const raised = rules.gains.filter((gain) => gain.place === place);
  const [first] = raised;
  if (first === undefined) return undefined;
  if (raised.some(({ gain_bps }) => gain_bps !== first.gain_bps))
    throw new Error(`Place ${place} raises its buildings by different shares`);
  return words.raisesBeside(
    formatBps(first.gain_bps),
    raised.map(({ building }) => buildingName(building, true)),
  );
};

export const facesASide = (rules: PlaceRules, category: BuildingType): boolean =>
  category === BuildingType.Armory || category === BuildingType.Tavern || !isPlace(rules, category);

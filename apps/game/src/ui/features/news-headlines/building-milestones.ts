import { raisedBuilding, raisedLineOf } from "@bibliothecadao/eternum";
import { buildingName, type BuildingType } from "@bibliothecadao/types";

type BuildingRow = { structure_id: bigint; category: number };

const isTopOfLine = (category: BuildingType): boolean =>
  raisedBuilding(category) === undefined && raisedLineOf(category) !== undefined;

/** A milestone belongs to the structure, never to an army deployed from it. */
export function createBuildingMilestones(snapshot: readonly BuildingRow[]) {
  const seen = new Set(snapshot.filter((row) => isTopOfLine(row.category)).map((row) => row.structure_id));
  return (row: BuildingRow | undefined, isLive: boolean): string | null => {
    if (!row || !isTopOfLine(row.category) || seen.has(row.structure_id)) return null;
    seen.add(row.structure_id);
    return isLive ? buildingName(row.category, false) : null;
  };
}

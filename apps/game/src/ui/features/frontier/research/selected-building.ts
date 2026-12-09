import { useCallback } from "react";

import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { BUILDINGS_CENTER, BuildingType } from "@bibliothecadao/types";

/** A standing building tapped on the realm's board: its type and its plot. */
export interface TappedBuilding {
  category: BuildingType;
  innerCol: number;
  innerRow: number;
}

/**
 * The standing building tapped on the board of `realm`, the realm the board draws, whose own card opens: a player's to
 * run, a viewer's to read. None for the keep (it has its own card), an empty plot, another realm, or the map.
 */
export const useTappedBuilding = (realm: NativeRows["Structure"] | null): TappedBuilding | null => {
  const { isMapView } = useQuery();
  const selected = useUIStore((state) => state.selectedBuildingHex);
  const plot = !isMapView && realm && selected?.structureId === safeInteger(realm.entity_id) ? selected : null;
  const select = useCallback(
    (store: NativeFactStore) => (realm !== null && plot !== null ? readTappedBuilding(store, realm, plot) : null),
    [realm, plot],
  );
  return useNativeSelection(BUILDING_MODELS, select);
};

const BUILDING_MODELS = ["Building"] as const;

const readTappedBuilding = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  { innerCol, innerRow }: { innerCol: number; innerRow: number },
): TappedBuilding | null => {
  if (innerCol === BUILDINGS_CENTER[0] && innerRow === BUILDINGS_CENTER[1]) return null;
  const building = store.get("Building", {
    game_id: realm.game_id,
    structure_id: realm.entity_id,
    inner_col: innerCol,
    inner_row: innerRow,
  });
  const category = building ? Number(building.category) : BuildingType.None;
  return category === BuildingType.None ? null : { category, innerCol, innerRow };
};

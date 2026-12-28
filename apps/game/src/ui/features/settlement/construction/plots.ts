import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { buildableRadius } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { BUILDINGS_CENTER, BuildingType, getHexDistance, type HexPosition } from "@bibliothecadao/types";
import { useCallback, useEffect } from "react";

type Realm = NativeRows["Structure"];
type PlotStore = Pick<NativeFactStore, "get">;

const CASTLE_PLOT: HexPosition = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };
const OPEN_PLOT_MODELS = ["Building"] as const;

const fromCastle = (plot: HexPosition): number => getHexDistance(CASTLE_PLOT, plot);

const standingOn = (store: PlotStore, realm: Realm, plot: HexPosition): BuildingType => {
  const building = store.get("Building", {
    game_id: realm.game_id,
    structure_id: realm.entity_id,
    inner_col: plot.col,
    inner_row: plot.row,
  });
  return building ? Number(building.category) : BuildingType.None;
};

export const isOpenPlot = (store: PlotStore, realm: Realm, plot: HexPosition): boolean => {
  const distance = fromCastle(plot);
  if (distance === 0 || distance > buildableRadius(realm.base.level)) return false;
  return standingOn(store, realm, plot) === BuildingType.None;
};

const realmPlots = (realm: Realm): HexPosition[] => {
  const radius = buildableRadius(realm.base.level);
  const plots: HexPosition[] = [];
  for (let row = CASTLE_PLOT.row - radius; row <= CASTLE_PLOT.row + radius; row += 1)
    for (let col = CASTLE_PLOT.col - radius; col <= CASTLE_PLOT.col + radius; col += 1) {
      const distance = fromCastle({ col, row });
      if (distance > 0 && distance <= radius) plots.push({ col, row });
    }
  return plots;
};

const openPlots = (store: PlotStore, realm: Realm): HexPosition[] =>
  realmPlots(realm).filter((plot) => isOpenPlot(store, realm, plot));

const nearest = (plots: HexPosition[]): HexPosition | undefined =>
  plots.toSorted((left, right) => fromCastle(left) - fromCastle(right))[0];

export const nearestOpenPlot = (store: PlotStore, realm: Realm): HexPosition | undefined =>
  nearest(openPlots(store, realm));

export const nearestBuilding = (store: PlotStore, realm: Realm, building: BuildingType): HexPosition | undefined =>
  nearest(realmPlots(realm).filter((plot) => standingOn(store, realm, plot) === building));

export const plotsHeld = (store: PlotStore, realm: Realm) => {
  const total = realmPlots(realm).length;
  return { used: total - openPlots(store, realm).length, total };
};

export const useOpenPlot = (realm: Realm | null): HexPosition | null => {
  const { isMapView } = useQuery();
  const selected = useUIStore((state) => state.selectedBuildingHex);
  const ordersAllowed = useUIStore(canIssueOrders);
  const tapped =
    !isMapView && ordersAllowed && realm && selected?.structureId === safeInteger(realm.entity_id) ? selected : null;
  const select = useCallback(
    (store: NativeFactStore) =>
      realm !== null && tapped !== null && isOpenPlot(store, realm, { col: tapped.innerCol, row: tapped.innerRow }),
    [realm, tapped],
  );
  const open = useNativeSelection(OPEN_PLOT_MODELS, select);
  return open && tapped ? { col: tapped.innerCol, row: tapped.innerRow } : null;
};

export const useBuildingGhost = (category: BuildingType | undefined, plots: HexPosition[], facing: number) => {
  const setPreviewBuilding = useUIStore((state) => state.setPreviewBuilding);
  const key = plots.map(({ col, row }) => `${col},${row}`).join(";");
  useEffect(() => {
    if (category === undefined || key === "") return;
    setPreviewBuilding({ type: category, plots: plotsOfKey(key), facing });
    return () => setPreviewBuilding(null);
  }, [category, key, facing, setPreviewBuilding]);
};

const plotsOfKey = (key: string): HexPosition[] =>
  key.split(";").map((plot) => {
    const [col, row] = plot.split(",").map(Number);
    return { col: col!, row: row! };
  });

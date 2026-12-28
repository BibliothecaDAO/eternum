import { BUILDINGS_CENTER, BuildingType, type HexPosition, ResourcesIds } from "@bibliothecadao/types";

export interface GhostEffect {
  figures: { resource: ResourcesIds; perSecond: number }[];
  helped: HexPosition[];
  edges: { beside: HexPosition; liked: boolean }[];
}

export type PreviewBuilding = {
  type: BuildingType;
  plots: HexPosition[];
  facing: number;
  effect?: GhostEffect;
};

export interface BuildModeStore {
  previewBuilding: PreviewBuilding | null;
  setPreviewBuilding: (previewBuilding: PreviewBuilding | null) => void;
  draggedPlots: HexPosition[];
  setDraggedPlots: (draggedPlots: HexPosition[]) => void;
  wantedBuild: BuildingType | null;
  castleUpgrade: string | null;
  callForRealm: (calls: Pick<BuildModeStore, "wantedBuild" | "castleUpgrade">) => void;
  existingBuildings: { col: number; row: number; type: BuildingType; entity?: string; resource?: ResourcesIds }[];
  setExistingBuildings: (
    existingBuildings: { col: number; row: number; type: BuildingType; entity?: string; resource?: ResourcesIds }[],
  ) => void;
}
export const createBuildModeStoreSlice = (set: (partial: Partial<BuildModeStore>) => void) => ({
  previewBuilding: null,
  setPreviewBuilding: (previewBuilding: PreviewBuilding | null) => {
    set({ previewBuilding });
  },
  draggedPlots: [],
  setDraggedPlots: (draggedPlots: HexPosition[]) => set({ draggedPlots }),
  wantedBuild: null,
  castleUpgrade: null,
  callForRealm: (calls: Pick<BuildModeStore, "wantedBuild" | "castleUpgrade">) => set(calls),
  existingBuildings: [{ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1], type: BuildingType.ResourceLabor }],
  setExistingBuildings: (
    existingBuildings: { col: number; row: number; type: BuildingType; entity?: string; resource?: ResourcesIds }[],
  ) => set({ existingBuildings }),
});

import type { BuildingType, HexPosition, ResourcesIds } from "@bibliothecadao/types";

export interface GhostFigure {
  resource: ResourcesIds;
  perSecond: number;
  said: string;
}

export interface GhostEffect {
  figures: GhostFigure[];
  helped: HexPosition[];
  edges: { beside: HexPosition; liked: boolean }[];
}

export type PreviewBuilding = {
  type: BuildingType;
  plots: HexPosition[];
  facing: number;
  turn?: (steps: number) => void;
  effect?: GhostEffect;
};

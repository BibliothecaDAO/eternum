import type { BuildingType, HexPosition } from "@bibliothecadao/types";

export interface GhostEffect {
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

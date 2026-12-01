import { TroopTier, TroopType } from "@bibliothecadao/types";
import type { SlotDirtyRange } from "../utils/instance-update-ranges";
import { Vector3, Euler, Color, CatmullRomCurve3, InstancedMesh, Group } from "three";
import { EasingType } from "../utils/easing";

export interface MovementData {
  startPos: Vector3;
  endPos: Vector3;
  progress: number;
  currentPathIndex: number;
  currentRotation: number;
  targetRotation: number;
}

export type ArmyPace = "walk" | "run";

export interface SplineMovementData {
  spline: CatmullRomCurve3;
  totalLength: number;
  journeyProgress: number;
  currentRotation: number;
  easingType: EasingType;
  // Anticipation + Overshoot
  anticipationTimer: number;
  settlementTimer: number;
  isAnticipating: boolean;
  isSettling: boolean;
  finalTangent: Vector3 | null;
  endpointCache: Vector3;
  // Terrain speed
  currentSpeedMultiplier: number;
  pace: ArmyPace;
  category: TroopType;
  tier: TroopTier;
  // Rhythmic bob + arrival slam
  elapsedTime: number;
  arrivalSlamTimer: number;
  isArrivalSlamming: boolean;
}

export interface ArmyInstanceData {
  entityId: number;
  position: Vector3;
  scale: Vector3;
  rotation?: Euler;
  color?: Color;
  isMoving: boolean;
  matrixIndex?: number;
  path?: Vector3[];
  category?: TroopType;
  tier?: TroopTier;
}

export enum ModelType {
  Knight1 = "knight1",
  Knight2 = "knight2",
  Knight3 = "knight3",
  Archer1 = "archer1",
  Archer2 = "archer2",
  Archer3 = "archer3",
  Paladin1 = "paladin1",
  Paladin2 = "paladin2",
  Paladin3 = "paladin3",
  ShipKnight1 = "ship-knight1",
  ShipKnight2 = "ship-knight2",
  ShipKnight3 = "ship-knight3",
  ShipArcher1 = "ship-archer1",
  ShipArcher2 = "ship-archer2",
  ShipArcher3 = "ship-archer3",
  ShipPaladin1 = "ship-paladin1",
  ShipPaladin2 = "ship-paladin2",
  ShipPaladin3 = "ship-paladin3",
}

export interface ModelData {
  group: Group;
  instancedMeshes: InstancedMesh[];
  activeInstances: Set<number>;
  /** Slots written since the last upload flush. */
  dirtySlots: SlotDirtyRange;
  ownsGeometry: boolean;
}

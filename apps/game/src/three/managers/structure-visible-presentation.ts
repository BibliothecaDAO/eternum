import { StructureType } from "@bibliothecadao/types";
import { Object3D, Vector3 } from "three";

/** Structures sit just above the terrain sample; the plate floats above the roofline. */
export const STRUCTURE_SURFACE_LIFT = 0.05;
/**
 * How far over its model's top a structure's plate sits: just over the roof of whatever is drawn, a camp or a tower,
 * so it neither cuts into a tall model nor floats over the tile behind a low one, where a unit may stand.
 */
export const PLATE_CLEARANCE = 0.45;

export function sitsDirectlyOnTerrain(structureType: unknown): boolean {
  return structureType === StructureType.Realm;
}

interface ApplyVisibleStructurePresentationInput<
  TStructure extends {
    entityId: TEntityId;
    hexCoords: { col: number; row: number };
    structureType: unknown;
  },
  TEntityId extends string | number | bigint,
> {
  structure: TStructure;
  rotationY: number;
  dummy: Object3D;
  scratchPosition: Vector3;
  scratchCompactLabelPosition: Vector3;
  getWorldPositionForHexCoordsInto: (col: number, row: number, target: Vector3) => void;
  /** How high the structure's model stands over its tile; its plate sits just over that. */
  resolveModelHeight: (structure: TStructure) => number;
  syncCompactLabel?: (structure: TStructure, position: Vector3) => void;
}

export function applyVisibleStructurePresentation<
  TStructure extends {
    entityId: TEntityId;
    hexCoords: { col: number; row: number };
    structureType: unknown;
  },
  TEntityId extends string | number | bigint,
>(input: ApplyVisibleStructurePresentationInput<TStructure, TEntityId>): void {
  const { col, row } = input.structure.hexCoords;
  input.getWorldPositionForHexCoordsInto(col, row, input.scratchPosition);
  input.scratchPosition.y += sitsDirectlyOnTerrain(input.structure.structureType) ? 0 : STRUCTURE_SURFACE_LIFT;
  input.dummy.position.copy(input.scratchPosition);
  input.dummy.rotation.y = input.rotationY;
  input.dummy.updateMatrix();

  input.scratchCompactLabelPosition.copy(input.scratchPosition);
  input.scratchCompactLabelPosition.y += input.resolveModelHeight(input.structure) + PLATE_CLEARANCE;
  input.syncCompactLabel?.(input.structure, input.scratchCompactLabelPosition);
}

import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  type InstancedMesh,
  LessDepth,
  Matrix4,
  Mesh,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { attribute, positionWorld, uniformArray, varying } from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";

import { HyperstructureModel } from "@/three/structures/hyperstructure-model";

const WHOLE_TOWER_PROGRESS = 99;
const OPACITY = 0.24;
const TINTS = { own: new Color(0x5fc79a), others: new Color(0xb9a8e6) } as const;
const NEAREST_ORDER = 1;
const TONE_ORDER = 2;

export type TowerSide = keyof typeof TINTS;

interface TowerStand {
  entityId: number;
  matrix: Matrix4;
}

export interface TowerToCome {
  side: TowerSide;
  above: number;
}

export interface TowersToCome {
  group: Group;
  show(towers: readonly TowerToCome[]): void;
  dispose(): void;
}

export function createTowersToCome(stands: readonly TowerStand[]): TowersToCome {
  const geometry = wholeTowers(stands);
  const above = stands.map(() => 0);
  const tints = stands.map(() => TINTS.others.clone());
  const materials = shapeMaterials(above, tints);
  const group = new Group();
  materials.forEach((material, index) => {
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = [NEAREST_ORDER, TONE_ORDER][index]!;
    group.add(mesh);
  });
  return {
    group,
    show(towers) {
      geometry.setDrawRange(0, towers.length > 0 ? Infinity : 0);
      towers.forEach((tower, index) => {
        above[index] = tower.above;
        tints[index]!.copy(TINTS[tower.side]);
      });
    },
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}

function shapeMaterials(above: number[], tints: Color[]) {
  const tower = attribute<"float">("tower", "float").toInt();
  const isLeftToBuild = positionWorld.y.greaterThan(
    varying(uniformArray(above, "float").element(tower)) as unknown as Node<"float">,
  );
  const nearest = new MeshBasicNodeMaterial({
    transparent: true,
    colorWrite: false,
    depthFunc: LessDepth,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const tone = new MeshBasicNodeMaterial({ transparent: true, opacity: OPACITY, depthFunc: LessDepth, fog: false });
  tone.colorNode = varying(uniformArray(tints, "color").element(tower)) as unknown as Node<"vec3">;
  for (const material of [nearest, tone]) material.maskNode = isLeftToBuild;
  return [nearest, tone] as const;
}

function wholeTowers(stands: readonly TowerStand[]): BufferGeometry {
  const model = new HyperstructureModel(stands.length);
  stands.forEach(({ entityId, matrix }, index) => {
    model.setMatrixAt(index, matrix);
    model.setConstructionAt(index, { entityId, progress: WHOLE_TOWER_PROGRESS, completed: false });
  });
  const pieces = stands.flatMap((_, index) => model.instancedMeshes.flatMap((mesh) => pieceOf(mesh, index)));
  const whole = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  model.dispose();
  return whole;
}

function pieceOf({ geometry, instanceMatrix }: InstancedMesh, tower: number): BufferGeometry[] {
  const stands = new Matrix4().fromArray(instanceMatrix.array, tower * 16);
  if (stands.determinant() === 0) return [];
  const position = geometry.getAttribute("position");
  const piece = new BufferGeometry();
  piece.setAttribute("position", position.clone());
  piece.setAttribute("tower", new Float32BufferAttribute(new Float32Array(position.count).fill(tower), 1));
  piece.setIndex(geometry.index?.clone() ?? Array.from({ length: position.count }, (_, vertex) => vertex));
  return [piece.applyMatrix4(stands)];
}

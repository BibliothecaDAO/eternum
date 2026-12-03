import { type BufferGeometry, Mesh, Object3D } from "three";
import { SHIP_WORLD_SCALE } from "./ship-sail-material";

export { SHIP_WORLD_SCALE };
export type ShipArmyClass = "knight" | "archer" | "paladin";
export type ShipTier = 1 | 2 | 3;

export function bakeShipWorldScale(scene: Object3D): void {
  const scaled = new Set<BufferGeometry>();
  scene.traverse((child) => {
    if (!(child instanceof Mesh) || scaled.has(child.geometry)) return;
    child.geometry.rotateY(Math.PI);
    child.geometry.scale(SHIP_WORLD_SCALE, SHIP_WORLD_SCALE, SHIP_WORLD_SCALE);
    scaled.add(child.geometry);
  });
}

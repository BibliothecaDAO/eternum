import {
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { PROCEDURAL_CHEST_PATH, resolveProceduralRewardTileKit } from "@/three/structures/reward-tile-kit";

import { speckleAt } from "./speckle";

const HINGE = { height: 0.54, back: 0.36, turn: -1.25 } as const;
const COINS = 26;

const isOfTheLid = (shape: BufferGeometry, corner: number): boolean => {
  const at = shape.getAttribute("position");
  return at.getY(corner) + at.getY(corner + 1) + at.getY(corner + 2) > HINGE.height * 3;
};

const partOf = (shape: BufferGeometry, wanted: (corner: number) => boolean): BufferGeometry => {
  const corners: number[] = [];
  for (let corner = 0; corner < shape.getAttribute("position").count; corner += 3)
    if (wanted(corner)) corners.push(corner, corner + 1, corner + 2);
  const part = shape.clone();
  part.setIndex(corners);
  return part;
};

const shadowed = (geometry: BufferGeometry, material: Mesh["material"]): Mesh => {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  return mesh;
};

const goldInside = (): Mesh[] => {
  const glow = new MeshBasicMaterial({ color: new Color("#ffcf6a").multiplyScalar(0.95), fog: false });
  const light = new Mesh(new PlaneGeometry(0.9, 0.58).rotateX(-Math.PI / 2).translate(0, 0.55, 0), glow);
  const coins = Array.from({ length: COINS }, (_, coin) => {
    const across = speckleAt(coin, 1) - 0.5;
    const heaped = speckleAt(coin, 2) * 0.13 * (1 - Math.abs(across) * 1.6);
    return new CylinderGeometry(0.075, 0.075, 0.022, 10)
      .rotateX(speckleAt(coin, 4) * 1.2)
      .rotateZ(speckleAt(coin, 5) * 1.2)
      .translate(across * 0.78, 0.57 + heaped, (speckleAt(coin, 3) - 0.5) * 0.44);
  });
  const gold = new MeshStandardMaterial({
    color: "#ffc648",
    metalness: 0.6,
    roughness: 0.3,
    emissive: "#ff9a20",
    emissiveIntensity: 0.18,
  });
  return [light, new Mesh(mergeGeometries(coins), gold)];
};

export const openChest = (): Group => {
  const [chest, lid] = [new Group(), new Group()];
  resolveProceduralRewardTileKit(PROCEDURAL_CHEST_PATH)!.scene.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const shape: BufferGeometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    const upper = partOf(shape, (corner) => isOfTheLid(shape, corner)).translate(0, -HINGE.height, HINGE.back);
    chest.add(
      shadowed(
        partOf(shape, (corner) => !isOfTheLid(shape, corner)),
        part.material,
      ),
    );
    lid.add(shadowed(upper, part.material));
  });
  lid.position.set(0, HINGE.height, -HINGE.back);
  lid.rotation.x = HINGE.turn;
  chest.add(lid, ...goldInside());
  return chest;
};

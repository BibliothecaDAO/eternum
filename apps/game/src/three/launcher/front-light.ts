import { Color, type Material, Mesh, MeshStandardMaterial, type Object3D, type Vector3 } from "three";
import type Node from "three/src/nodes/core/Node.js";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import { diffuseColor, materialEmissive, max, normalWorld, positionWorld, vec3 } from "three/tsl";

export interface FrontLight {
  tint: string;
  power: number;
  reach: number;
}

type Lit = (MeshStandardMaterial | MeshStandardNodeMaterial) & { emissiveNode?: Node<"vec3"> | null };

const isLit = (material: Material): material is Lit =>
  material instanceof MeshStandardMaterial || material instanceof MeshStandardNodeMaterial;

const lightFrom = (at: Vector3, { tint, power, reach }: FrontLight): Node<"vec3"> => {
  const { r, g, b } = new Color(tint).multiplyScalar(power / Math.PI);
  const way = vec3(at.x, at.y, at.z).sub(positionWorld);
  const far = way.length();
  const fades = far.div(reach).pow(4).oneMinus().clamp(0, 1);
  const falls = fades.mul(fades).div(max(far.mul(far), 0.2));
  return diffuseColor.rgb.mul(vec3(r, g, b)).mul(falls.mul(max(normalWorld.dot(way.div(far)), 0)));
};

export const lightFromTheFront = (models: readonly Object3D[], at: Vector3, light: FrontLight): void => {
  const shone = lightFrom(at, light);
  const worn = new Map<Material, Material>();
  const litOf = (material: Material): Material => {
    if (!isLit(material)) return material;
    const lit = material.clone() as Lit;
    lit.emissiveNode = ((lit.emissiveNode ?? materialEmissive) as Node<"vec3">).add(shone);
    const key = `${material.customProgramCacheKey()}|front|${at.toArray().join()}|${Object.values(light).join()}`;
    lit.customProgramCacheKey = () => key;
    return lit;
  };
  const shine = (part: Object3D): void => {
    if (!(part instanceof Mesh) || Array.isArray(part.material)) return;
    if (!worn.has(part.material)) worn.set(part.material, litOf(part.material));
    part.material = worn.get(part.material)!;
  };
  for (const model of models) model.traverse(shine);
};

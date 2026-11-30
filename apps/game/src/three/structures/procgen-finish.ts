import {
  bumpMap,
  float,
  materialColor,
  mix,
  mx_noise_float,
  normalLocal,
  positionLocal,
  smoothstep,
  vec3,
} from "three/tsl";
import { type BufferGeometry, type Material, Mesh } from "three";
import { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";

export function createStoneMaterial(): FrostedStandardNodeMaterial {
  const material = new FrostedStandardNodeMaterial({ roughness: 0.9, metalness: 0.04 });
  material.name = "Procgen stone";
  material.vertexColors = true;
  const streak = mx_noise_float(vec3(positionLocal.x.mul(26), positionLocal.y.mul(3.2), positionLocal.z.mul(26)))
    .mul(0.5)
    .add(0.5);
  const fleck = mx_noise_float(positionLocal.mul(60)).mul(0.5).add(0.5);
  const top = smoothstep(0.6, 0.95, normalLocal.y);
  const foot = mix(float(0.55), float(1), smoothstep(-0.01, 0.07, positionLocal.y));
  const finish = mix(float(0.74), float(1.1), streak)
    .mul(fleck.mul(0.14).add(0.93))
    .mul(top.mul(0.24).add(1))
    .mul(foot);
  material.colorNode = materialColor.mul(finish);
  material.roughnessNode = mix(float(0.92), float(0.52), top);
  material.normalNode = bumpMap(streak.mul(0.65).add(fleck.mul(0.35)), float(0.05));
  return material;
}

export function createTrimMaterial(): FrostedStandardNodeMaterial {
  const material = new FrostedStandardNodeMaterial({ roughness: 0.34, metalness: 0.82 });
  material.vertexColors = true;
  material.name = "Procgen trim";
  return material;
}

export function finishedMesh(geometry: BufferGeometry, material: Material, name: string): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

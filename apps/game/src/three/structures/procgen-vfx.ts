import { type BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial } from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { attribute, materialEmissive, positionLocal, sin, vec3 } from "three/tsl";
import { mapAnimationTime } from "../effects/endgame/state";

const CRYSTAL_BOB = 0.025;

export function phasedShard(geometry: BufferGeometry, phase: number): BufferGeometry {
  const phases = new Float32Array(geometry.getAttribute("position").count).fill(phase);
  geometry.setAttribute("aPhase", new Float32BufferAttribute(phases, 1));
  return geometry;
}

export function createHoveringCrystalMaterial(glow: string): MeshStandardMaterial {
  const material = new MeshStandardNodeMaterial({
    color: new Color(glow),
    emissive: new Color(glow),
    emissiveIntensity: 1.3,
    roughness: 0.18,
    metalness: 0.2,
    flatShading: true,
  });
  material.name = "Site crystal";
  const clock = mapAnimationTime.add(attribute<"float">("aPhase", "float"));
  material.positionNode = positionLocal.add(vec3(0, sin(clock.mul(1.4)).mul(CRYSTAL_BOB), 0));
  material.emissiveNode = materialEmissive.mul(sin(clock.mul(2.2)).mul(0.3).add(1));
  return material as unknown as MeshStandardMaterial;
}

import { FLAT_EFFECT } from "../materials/effect-sides";
import { AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Mesh } from "three";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import {
  mx_noise_float,
  mx_worley_noise_vec2,
  output,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  uniform,
  userData,
  vec3,
  vec4,
} from "three/tsl";
import { mapAnimationTime } from "../effects/endgame/state";
import { WORLD_FOG } from "../terrain/terrain-world-fog";

const RINGS = 12;
const SPOKES = 36;
const LIFT = 0.018;
const INNER = 0.25;
const BLOOM_REACH = 0.4;

const GROUND_LIGHT_PART = "ground-light";

export function createGroundLight(color: string, reach: number): Mesh {
  return groundLightMesh(reach, createGroundLightMaterial(uniform(new Color(color)), reach));
}

export function createGateLights(reach: number) {
  const tint = userData("gateTint", "color") as unknown as Node<"color">;
  const material = createGroundLightMaterial(tint, reach);
  return (color: string) => {
    const mesh = groundLightMesh(reach, material);
    mesh.userData.gateTint = new Color(color);
    return mesh;
  };
}

function groundLightMesh(reach: number, material: MeshStandardNodeMaterial): Mesh {
  const mesh = new Mesh(createGroundLightDisc(reach), material);
  mesh.name = "GROUND / light";
  mesh.userData.spirePart = GROUND_LIGHT_PART;
  mesh.userData.groundLight = true;
  return mesh;
}

export function isGroundLight(mesh: Mesh): boolean {
  return mesh.userData.groundLight === true;
}

function createGroundLightDisc(reach: number): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= RINGS; ring += 1) {
    const radius = (ring / RINGS) * reach;
    for (let spoke = 0; spoke < SPOKES; spoke += 1) {
      const angle = (spoke / SPOKES) * Math.PI * 2;
      positions.push(Math.cos(angle) * radius, LIFT, Math.sin(angle) * radius);
    }
  }
  for (let ring = 0; ring < RINGS; ring += 1) {
    for (let spoke = 0; spoke < SPOKES; spoke += 1) {
      const a = ring * SPOKES + spoke;
      const b = ring * SPOKES + ((spoke + 1) % SPOKES);
      indices.push(a, a + SPOKES, b, b, a + SPOKES, b + SPOKES);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

function createGroundLightMaterial(tint: Node<"color">, reach: number): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({
    ...FLAT_EFFECT,
    roughness: 1,
    metalness: 0,
    blending: AdditiveBlending,
  });
  material.name = "Ground light";
  const at = positionLocal.xz;
  const distance = at.length();
  const cell = mx_worley_noise_vec2(at.mul(2.4).add(mx_noise_float(at.mul(1.3)).mul(0.3)), 1).toVar();
  const cracks = smoothstep(0.07, 0.0, cell.y.sub(cell.x));
  const fade = smoothstep(reach, INNER, distance);
  const wave = sin(mapAnimationTime.mul(0.9).sub(distance.mul(2.6)))
    .mul(0.3)
    .add(0.75);
  const spill = smoothstep(reach * 0.55, 0.12, distance).mul(0.22);
  material.colorNode = vec3(0);
  const light = tint.mul(cracks.mul(fade).mul(wave).mul(2.4).add(spill.mul(wave)));
  const revealed = WORLD_FOG.revealedHexAt(positionWorld.xz);
  const bloomed = revealed.mul(WORLD_FOG.clearOfFogWithin(BLOOM_REACH, positionWorld.xz));
  material.opacityNode = revealed;
  material.emissiveNode = light.mul(bloomed);
  material.outputNode = output.add(vec4(light.mul(bloomed.oneMinus()), 0));
  return material;
}

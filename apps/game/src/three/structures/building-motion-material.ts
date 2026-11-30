import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  OctahedronGeometry,
  SphereGeometry,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type Node from "three/src/nodes/core/Node.js";
import type NodeBuilder from "three/src/nodes/core/NodeBuilder.js";
import {
  attribute,
  cos,
  float,
  fract,
  hash,
  instanceIndex,
  positionGeometry,
  positionLocal,
  select,
  sin,
  smoothstep,
  vec2,
  vec3,
} from "three/tsl";
import { mapAnimationTime } from "../effects/endgame/state";
import type { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";
import { createProcgenGlowMaterial, type ProcgenGlowOptions } from "./procgen-glow-material";
import { createProcgenMasonryMaterial } from "./procgen-masonry-material";
import { assembleKitGltf, asProceduralGltf, combineParts, type KitPart, piece } from "./realm-kit-primitives";

const ANIMATED_MASONRY_KEY = "eternum-procgen-building-motion-v1";
const TAU = 6.2831853;
const PI = 3.1415926;

type MotionTag = readonly [number, number, number, number];

export interface AnimatedKitPart extends KitPart {
  readonly motion?: MotionTag;
}

export interface AnimatedKitParts {
  readonly masonry: AnimatedKitPart[];
  readonly glow: KitPart[];
}

const BUILDING_HEARTH_GLOW: ProcgenGlowOptions = {
  emissive: "#ff9b3d",
  emissiveIntensity: 1.35,
  pulseSpeed: 0.75,
  pulseDepth: 0.14,
  fissureWeight: 0.22,
  fissureHotColor: "#ffe4a8",
  foldLightWeight: 0.12,
  roughness: 0.28,
  metalness: 0.1,
};

export const SHARED_PROP_PALETTE = {
  rubble: "#8c8474",
  rubbleDark: "#6a6457",
  timber: "#6b472b",
  timberDark: "#452c19",
  timberLight: "#8c623d",
  thatch: "#cfa968",
  thatchShade: "#b18a4d",
  iron: "#3a3c40",
  steel: "#838e99",
  smoke: "#d7d3cb",
  smokeShade: "#bab5ac",
} as const;

export const CLOTH_SWAY = { x: 0.35, y: 0.16, z: 1 } as const;

export function windmillMotion(pivotX: number, pivotY: number, speed = 1.35): MotionTag {
  return [pivotX, pivotY, speed, 1];
}

export function wheatMotion(amplitude: number, baseY = 0): MotionTag {
  return [amplitude, baseY, 0, 2];
}

export function clothMotion(anchorX: number, anchorZ: number, amplitude = 0.08): MotionTag {
  return [anchorX, anchorZ, amplitude, 3];
}

function smokeMotion(originX: number, originY: number, originZ: number, phaseOffset: number): MotionTag {
  return [originX, originY, originZ, 4 + phaseOffset];
}

export function addMotionPiece(
  target: AnimatedKitPart[],
  geometry: BufferGeometry,
  color: string,
  motion: MotionTag,
  x = 0,
  y = 0,
  z = 0,
  yaw = 0,
): void {
  target.push({ ...piece(geometry, color, x, y, z, yaw), motion });
}

export function addCornerFieldstones(
  target: AnimatedKitPart[],
  cx: number,
  cz: number,
  radiusX: number,
  radiusZ: number,
  count: number,
): void {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.38;
    const size = 0.043 + (i % 3) * 0.011;
    const rock = new IcosahedronGeometry(size, 0);
    rock.scale(1.15, 0.52, 0.94);
    target.push(
      piece(
        rock,
        i % 2 === 0 ? SHARED_PROP_PALETTE.rubble : SHARED_PROP_PALETTE.rubbleDark,
        cx + Math.cos(angle) * radiusX,
        size * 0.52,
        cz + Math.sin(angle) * radiusZ,
        angle * 0.7,
      ),
    );
  }
}

export function addWoodBarrel(target: AnimatedKitPart[], x: number, z: number, radius = 0.052, height = 0.12): void {
  target.push(
    piece(
      new CylinderGeometry(radius * 0.88, radius * 0.92, height, 10),
      SHARED_PROP_PALETTE.timberLight,
      x,
      height / 2,
      z,
    ),
    piece(new CylinderGeometry(radius, radius, height * 0.16, 10), SHARED_PROP_PALETTE.iron, x, height * 0.28, z),
    piece(new CylinderGeometry(radius, radius, height * 0.16, 10), SHARED_PROP_PALETTE.iron, x, height * 0.72, z),
  );
}

export function addTrainingDummy(target: AnimatedKitPart[], x: number, z: number): void {
  target.push(
    piece(new CylinderGeometry(0.017, 0.021, 0.22, 6), SHARED_PROP_PALETTE.timberDark, x, 0.11, z),
    piece(new BoxGeometry(0.145, 0.023, 0.023), SHARED_PROP_PALETTE.timber, x, 0.16, z),
    piece(new CylinderGeometry(0.037, 0.043, 0.092, 7), SHARED_PROP_PALETTE.thatch, x, 0.16, z),
    piece(new SphereGeometry(0.031, 6, 5), SHARED_PROP_PALETTE.thatchShade, x, 0.228, z),
  );
}

export function addWeaponRack(target: AnimatedKitPart[], x: number, z: number, yaw = 0): void {
  const addLocal = (geometry: BufferGeometry, color: string, lx = 0, ly = 0, lz = 0) => {
    geometry.translate(lx, ly, lz).rotateY(yaw).translate(x, 0, z);
    target.push({ geometry, color });
  };
  addLocal(new BoxGeometry(0.24, 0.024, 0.065), SHARED_PROP_PALETTE.timberDark, 0, 0.012, 0);
  for (const sx of [-0.1, 0.1]) {
    addLocal(new BoxGeometry(0.026, 0.18, 0.026), SHARED_PROP_PALETTE.timber, sx, 0.09, 0);
  }
  addLocal(new BoxGeometry(0.24, 0.022, 0.026), SHARED_PROP_PALETTE.timberLight, 0, 0.145, 0);
  for (const sx of [-0.065, 0, 0.065]) {
    addLocal(new CylinderGeometry(0.0085, 0.0085, 0.28, 5), SHARED_PROP_PALETTE.timberLight, sx, 0.14, 0.014);
    addLocal(new ConeGeometry(0.016, 0.05, 4), SHARED_PROP_PALETTE.steel, sx, 0.295, 0.014);
  }
}

export function addChimneySmoke(target: AnimatedKitPart[], x: number, y: number, z: number, radius = 0.036): void {
  const phases = [0, 0.33, 0.67] as const;
  for (let i = 0; i < phases.length; i++) {
    const puff = new IcosahedronGeometry(radius * (1 - i * 0.1), 1);
    puff.scale(1.08, 0.86, 1.04);
    addMotionPiece(
      target,
      puff,
      i % 2 === 0 ? SHARED_PROP_PALETTE.smoke : SHARED_PROP_PALETTE.smokeShade,
      smokeMotion(x, y, z, phases[i]!),
      x,
      y,
      z,
    );
  }
}

export function addFlutteringPennant(
  target: AnimatedKitPart[],
  options: {
    x: number;
    y: number;
    z: number;
    poleHeight: number;
    clothColor: string;
    trimColor: string;
  },
): void {
  const { x, y, z, poleHeight, clothColor, trimColor } = options;
  const flutter = clothMotion(x, z, 0.085);
  target.push(
    piece(new CylinderGeometry(0.014, 0.019, poleHeight, 6), SHARED_PROP_PALETTE.timberDark, x, y + poleHeight / 2, z),
    piece(new OctahedronGeometry(0.022, 0), trimColor, x, y + poleHeight + 0.018, z),
  );
  addMotionPiece(
    target,
    new BoxGeometry(0.18, 0.098, 0.012, 4, 1, 1),
    clothColor,
    flutter,
    x + 0.09,
    y + poleHeight - 0.058,
    z,
  );
  addMotionPiece(
    target,
    new BoxGeometry(0.184, 0.018, 0.016, 4, 1, 1),
    trimColor,
    flutter,
    x + 0.09,
    y + poleHeight - 0.01,
    z,
  );
  addMotionPiece(
    target,
    new BoxGeometry(0.184, 0.018, 0.016, 4, 1, 1),
    trimColor,
    flutter,
    x + 0.09,
    y + poleHeight - 0.106,
    z,
  );
}

let sharedMotionPositionNode: Node<"vec3"> | null = null;

function getSharedMotionPositionNode(): Node<"vec3"> {
  if (!sharedMotionPositionNode) {
    sharedMotionPositionNode = buildBuildingMotionPositionNode();
  }
  return sharedMotionPositionNode;
}

function buildBuildingMotionPositionNode(): Node<"vec3"> {
  const m = attribute("aMotion", "vec4") as unknown as Node<"vec4">;
  const p = positionGeometry as unknown as Node<"vec3">;
  const mode = m.w;
  const phase = hash(instanceIndex).mul(TAU);

  const rotorAngle = mapAnimationTime.mul(m.z).add(phase);
  const rx = p.x.sub(m.x);
  const ry = p.y.sub(m.y);
  const rotC = cos(rotorAngle);
  const rotS = sin(rotorAngle);
  const windmillPos = vec3(rx.mul(rotC).sub(ry.mul(rotS)).add(m.x), rx.mul(rotS).add(ry.mul(rotC)).add(m.y), p.z);

  const wheatMask = smoothstep(m.y, m.y.add(0.14), p.y);
  const wheatGust = sin(mapAnimationTime.mul(2.3).add(p.x.mul(7.0)).add(p.z.mul(5.5)).add(phase));
  const wheatPos = p.add(
    vec3(wheatGust.mul(m.x).mul(wheatMask), float(0), wheatGust.mul(m.x.mul(0.55)).mul(wheatMask)),
  );

  const clothDist = vec2(p.x.sub(m.x), p.z.sub(m.y)).length();
  const clothWave = sin(mapAnimationTime.mul(5.1).sub(clothDist.mul(14.0)).add(phase))
    .mul(clothDist)
    .mul(m.z);
  const clothPos = p.add(vec3(clothWave.mul(CLOTH_SWAY.x), clothWave.mul(CLOTH_SWAY.y), clothWave.mul(CLOTH_SWAY.z)));

  const smokeOffset = mode.sub(4.0);
  const smokeCycle = fract(mapAnimationTime.mul(0.36).add(smokeOffset).add(phase.mul(0.15915494)));
  const smokeScale = sin(smokeCycle.mul(PI)).mul(0.92).add(0.08);
  const smokeOrigin = vec3(m.x, m.y, m.z);
  const smokeDrift = vec3(
    sin(smokeCycle.mul(5.0).add(phase)).mul(0.032).add(smokeCycle.mul(0.055)),
    smokeCycle.mul(0.28),
    cos(smokeCycle.mul(4.2).add(phase)).mul(0.024).add(smokeCycle.mul(0.025)),
  );
  const smokePos = smokeOrigin.add(p.sub(smokeOrigin).mul(smokeScale)).add(smokeDrift);

  const isRotor = mode.greaterThan(0.5).and(mode.lessThan(1.5));
  const isWheat = mode.greaterThan(1.5).and(mode.lessThan(2.5));
  const isCloth = mode.greaterThan(2.5).and(mode.lessThan(3.5));
  const isSmoke = mode.greaterThan(3.5);

  const withSmoke = select(isSmoke, smokePos, p);
  const withCloth = select(isCloth, clothPos, withSmoke);
  const withWheat = select(isWheat, wheatPos, withCloth);
  return select(isRotor, windmillPos, withWheat) as unknown as Node<"vec3">;
}

function applyAnimatedMasonryBehavior(material: FrostedStandardNodeMaterial): FrostedStandardNodeMaterial {
  material.name = "Procgen animated building masonry";
  material.customProgramCacheKey = () => ANIMATED_MASONRY_KEY;
  const baseSetupPosition = material.setupPosition.bind(material);
  material.setupPosition = (builder: NodeBuilder) => {
    positionLocal.assign(getSharedMotionPositionNode());
    return baseSetupPosition(builder);
  };
  material.clone = () => {
    const cloned = applyAnimatedMasonryBehavior(createProcgenMasonryMaterial());
    cloned.copy(material);
    return cloned;
  };
  return material;
}

function createAnimatedBuildingMasonryMaterial(): FrostedStandardNodeMaterial {
  return applyAnimatedMasonryBehavior(createProcgenMasonryMaterial());
}

function stampMotionAttribute(parts: readonly AnimatedKitPart[], rotateY: number): KitPart[] {
  const c = Math.cos(rotateY);
  const s = Math.sin(rotateY);
  return parts.map(({ geometry, color, motion }) => {
    const count = geometry.getAttribute("position").count;
    const values = new Float32Array(count * 4);
    if (motion) {
      let [mx, my, mz, mw] = motion;
      if (rotateY !== 0) {
        if (mw >= 0.5 && mw < 1.5) {
          mx *= c;
          mz *= c;
        } else if (mw >= 2.5 && mw < 3.5) {
          const rx = mx * c + my * s;
          const ry = -mx * s + my * c;
          mx = rx;
          my = ry;
        } else if (mw >= 3.5) {
          const rx = mx * c + mz * s;
          const rz = -mx * s + mz * c;
          mx = rx;
          mz = rz;
        }
      }
      for (let i = 0; i < count; i++) {
        const offset = i * 4;
        values[offset] = mx;
        values[offset + 1] = my;
        values[offset + 2] = mz;
        values[offset + 3] = mw;
      }
    }
    geometry.setAttribute("aMotion", new Float32BufferAttribute(values, 4));
    return { geometry, color };
  });
}

export function assembleAnimatedHearthBuildingGltf(name: string, parts: AnimatedKitParts, rotateY: number): GLTF {
  const scene = new Group();
  scene.name = name;
  const masonryMesh = new Mesh(
    combineParts(stampMotionAttribute(parts.masonry, rotateY)).rotateY(rotateY),
    createAnimatedBuildingMasonryMaterial(),
  );
  masonryMesh.name = `${name}:masonry`;
  scene.add(masonryMesh);
  if (parts.glow.length > 0) {
    const glowMesh = new Mesh(
      combineParts(parts.glow).rotateY(rotateY),
      createProcgenGlowMaterial(BUILDING_HEARTH_GLOW),
    );
    glowMesh.name = `${name}:glow`;
    scene.add(glowMesh);
  }
  return asProceduralGltf(scene);
}

export function assembleAnimatedSupportBuildingGltf(name: string, parts: AnimatedKitParts, rotateY: number): GLTF {
  const gltf = assembleKitGltf(
    name,
    { masonry: stampMotionAttribute(parts.masonry, rotateY), glow: parts.glow },
    rotateY,
  );
  const masonryMesh = gltf.scene.getObjectByName(`${name}:masonry`);
  if (masonryMesh instanceof Mesh) {
    const previous = Array.isArray(masonryMesh.material) ? masonryMesh.material : [masonryMesh.material];
    for (const material of previous) material.dispose();
    masonryMesh.material = createAnimatedBuildingMasonryMaterial();
  }
  return gltf;
}

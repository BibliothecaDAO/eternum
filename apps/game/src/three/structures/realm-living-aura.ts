import brandPalette from "@/brand/palette.json";
import { ASPECT_HEX } from "@/tokens";
import { aspects, type AspectId } from "@bibliothecadao/types";
import {
  AdditiveBlending,
  Box3,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  OctahedronGeometry,
  type Object3D,
  Vector3,
} from "three";
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from "three/webgpu";
import {
  abs,
  attribute,
  clamp,
  cos,
  float,
  hash,
  instanceIndex,
  instancedMesh,
  max,
  mix,
  normalView,
  positionGeometry,
  positionLocal,
  positionViewDirection,
  pow,
  select,
  sin,
  smoothstep,
  subBuild,
  uniform,
  uv,
  varying,
  vec3,
} from "three/tsl";
import { mapAnimationTime as time } from "../effects/endgame/state";
import { createInstancedMeshWithSharedMatrices } from "../utils/create-instanced-mesh";

const TAU = Math.PI * 2;
const WONDER_AURA_BASIC_KEY = "eternum-wonder-aura-local-basic-v1";
const WONDER_AURA_STANDARD_KEY = "eternum-wonder-aura-local-standard-v1";

function setupPreInstancePosition(
  positionNode: MeshBasicNodeMaterial["positionNode"],
  builder: Parameters<MeshBasicNodeMaterial["setupPosition"]>[0],
) {
  if (positionNode !== null) {
    positionLocal.assign(subBuild(positionNode, "POSITION", "vec3"));
  }
  const { object } = builder;
  if (object instanceof InstancedMesh && object.instanceMatrix?.isInstancedBufferAttribute) {
    instancedMesh(object);
  }
  return positionLocal;
}

class LocalSpaceBasicNodeMaterial extends MeshBasicNodeMaterial {
  private readonly cacheKey: string;

  constructor(
    aspect: AspectId,
    instanced: boolean,
    parameters: ConstructorParameters<typeof MeshBasicNodeMaterial>[0],
  ) {
    super(parameters);
    this.cacheKey = `${WONDER_AURA_BASIC_KEY}-aspect-${aspect}-${instanced ? "i" : "s"}`;
  }

  override setupPosition(builder: Parameters<MeshBasicNodeMaterial["setupPosition"]>[0]) {
    return setupPreInstancePosition(this.positionNode, builder);
  }

  override customProgramCacheKey(): string {
    return this.cacheKey;
  }
}

class LocalSpaceStandardNodeMaterial extends MeshStandardNodeMaterial {
  private readonly cacheKey: string;

  constructor(instanced: boolean, parameters: ConstructorParameters<typeof MeshStandardNodeMaterial>[0]) {
    super(parameters);
    this.cacheKey = `${WONDER_AURA_STANDARD_KEY}-${instanced ? "i" : "s"}`;
  }

  override setupPosition(builder: Parameters<MeshStandardNodeMaterial["setupPosition"]>[0]) {
    return setupPreInstancePosition(this.positionNode, builder);
  }

  override customProgramCacheKey(): string {
    return this.cacheKey;
  }
}

interface WonderAspectColors {
  readonly primary: string;
  readonly secondary: string;
  readonly hot: string;
}

const WONDER_ASPECT_COLORS = {
  1: {
    primary: ASPECT_HEX[1],
    secondary: brandPalette.brand["action-gold"],
    hot: brandPalette.brand.spark,
  },
  2: {
    primary: ASPECT_HEX[2],
    secondary: brandPalette.aspects.luminary.trim,
    hot: brandPalette.brand.cream,
  },
  3: {
    primary: brandPalette.aspects.havoc.heart,
    secondary: ASPECT_HEX[3],
    hot: brandPalette.brand["mark-gold"],
  },
  4: {
    primary: ASPECT_HEX[4],
    secondary: brandPalette.aspects.insight.secondary,
    hot: brandPalette.brand.cream,
  },
} as const satisfies Record<AspectId, WonderAspectColors>;

const VALID_ASPECTS = new Set<number>(aspects.map((entry) => entry.id));

function detectSourceAspect(source: Object3D): AspectId {
  let found: AspectId | null = null;
  source.traverse((node) => {
    if (found !== null) return;
    const candidate = node.userData.wonderAspect;
    if (typeof candidate === "number" && VALID_ASPECTS.has(candidate)) {
      found = candidate as AspectId;
    }
  });
  if (found === null) {
    throw new Error(`Wonder source ${source.name || "<unnamed>"} is missing userData.wonderAspect`);
  }
  return found;
}

export class RealmLivingAura {
  readonly mesh: Mesh;
  readonly accentMesh?: Mesh;
  readonly allMeshes: readonly Mesh[];
  readonly aspect: AspectId;
  private readonly seeds: InstancedBufferAttribute | null;
  private readonly phase = uniform(0);
  private readonly placement?: InstancedMesh;
  private disposed = false;

  constructor(source: Object3D, placement?: InstancedMesh) {
    this.aspect = detectSourceAspect(source);
    const bounds = new Box3().setFromObject(source);
    const top = Math.max(0.8, Number.isFinite(bounds.max.y) ? bounds.max.y : 1.4);

    const geometry = buildAspectAuraGeometry(this.aspect, top);
    this.placement = placement;
    const capacity = placement?.instanceMatrix.count ?? 0;
    this.seeds = placement ? new InstancedBufferAttribute(new Float32Array(capacity), 1) : null;
    if (this.seeds) {
      geometry.setAttribute("wonderPhase", this.seeds);
    }

    const material = this.createAdditiveMaterial(Boolean(placement));
    this.mesh = placement
      ? createInstancedMeshWithSharedMatrices(geometry, material, placement)
      : new Mesh(geometry, material);
    this.mesh.name = "Wonder rising aura";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.raycast = () => {};
    this.mesh.renderOrder = 11;

    if (this.aspect === 3) {
      const splinterGeo = buildHavocSplintersGeometry(top);
      if (this.seeds) splinterGeo.setAttribute("wonderPhase", this.seeds);
      const splinterMat = this.createHavocSplinterMaterial(Boolean(placement));
      const splinters = placement
        ? createInstancedMeshWithSharedMatrices(splinterGeo, splinterMat, placement)
        : new Mesh(splinterGeo, splinterMat);
      splinters.name = "Wonder havoc splinters";
      splinters.frustumCulled = false;
      splinters.castShadow = false;
      splinters.receiveShadow = false;
      splinters.raycast = () => {};
      this.accentMesh = splinters;
    }

    this.allMeshes = this.accentMesh ? [this.mesh, this.accentMesh] : [this.mesh];
  }

  setEntityAt(index: number, entityId: string | number | bigint): void {
    const seed = BigInt(entityId);
    const phase = Number(seed % 997n) / 997;
    if (this.seeds) {
      this.seeds.setX(index, phase);
      this.seeds.needsUpdate = true;
    } else {
      this.phase.value = phase;
    }
  }

  syncCount(): void {
    if (!this.placement) return;
    const count = this.placement.count;
    (this.mesh as InstancedMesh).count = count;
    if (this.accentMesh) (this.accentMesh as InstancedMesh).count = count;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const mesh of this.allMeshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as MeshBasicNodeMaterial | MeshStandardNodeMaterial).dispose();
      if (mesh instanceof InstancedMesh) mesh.dispose();
    }
  }

  private createAdditiveMaterial(instanced: boolean): MeshBasicNodeMaterial {
    const material = new LocalSpaceBasicNodeMaterial(this.aspect, instanced, {
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      blending: AdditiveBlending,
      toneMapped: false,
    });

    const instancePhase = instanced ? attribute<"float">("wonderPhase", "float").add(hash(instanceIndex)) : this.phase;
    const layer = attribute<"float">("auraLayer", "float");
    const seed = attribute<"float">("auraSeed", "float");
    const baseColor = varying(attribute<"vec3">("auraColor", "vec3"), "vWonderColor");
    const spinFlow = attribute<"vec2">("auraSpin", "vec2");

    const clock = time.add(instancePhase.mul(TAU));
    const spinAngle = clock.mul(spinFlow.x);
    const rotCos = cos(spinAngle);
    const rotSin = sin(spinAngle);
    const rx = positionGeometry.x.mul(rotCos).sub(positionGeometry.z.mul(rotSin));
    const rz = positionGeometry.x.mul(rotSin).add(positionGeometry.z.mul(rotCos));

    const isRibbon = layer.lessThan(0.5);
    const isGround = layer.greaterThan(0.5).and(layer.lessThan(1.5));

    const waveAmp = float(this.aspect === 2 ? 0.055 : this.aspect === 3 ? 0.048 : 0.028);
    const wave = sin(clock.mul(2.1).add(uv().x.mul(12.0)).add(seed.mul(TAU))).mul(waveAmp);
    const flutter = cos(clock.mul(1.5).add(uv().y.mul(8.0)).add(seed.mul(TAU))).mul(waveAmp.mul(0.5));
    const ribbonPos = vec3(rx.add(wave), positionGeometry.y.add(flutter), rz.add(wave.mul(0.7)));

    const groundPulse = sin(clock.mul(1.8).add(seed.mul(TAU))).mul(0.008);
    const groundPos = vec3(rx, positionGeometry.y.add(groundPulse), rz);

    const riseCycle = time.mul(spinFlow.y).add(seed).add(instancePhase).fract();
    const moteLift = select(
      spinFlow.y.greaterThan(0.01),
      riseCycle.mul(0.52),
      sin(clock.mul(1.4).add(seed.mul(TAU))).mul(0.035),
    );
    const crownPos = vec3(rx, positionGeometry.y.add(moteLift), rz);

    material.positionNode = select(isRibbon, ribbonPos, select(isGround, groundPos, crownPos));

    const uvCoord = uv();
    const vEdge = uvCoord.y.mul(float(1).sub(uvCoord.y)).mul(4.0).clamp(0, 1);
    const uEdge = uvCoord.x.mul(float(1).sub(uvCoord.x)).mul(4.0).clamp(0, 1);

    const scroll = uvCoord.x.mul(this.aspect === 3 ? 9.0 : 6.0).sub(clock.mul(this.aspect === 3 ? 2.4 : 1.35));
    const streakA = sin(scroll.add(uvCoord.y.mul(5.0)).add(seed.mul(TAU)))
      .mul(0.5)
      .add(0.5);
    const streakB = sin(scroll.mul(2.1).sub(uvCoord.y.mul(9.0)))
      .mul(0.5)
      .add(0.5);
    const ribbonPattern = pow(max(float(0.0001), vEdge), float(1.45))
      .mul(smoothstep(0.0, 0.14, uvCoord.x))
      .mul(smoothstep(0.0, 0.14, float(1).sub(uvCoord.x)))
      .mul(streakA.mul(0.55).add(streakB.mul(0.35)).add(0.28));

    const runeDash = sin(uvCoord.x.mul(this.aspect === 3 ? 18.0 : 28.0).add(clock.mul(1.2)))
      .mul(0.35)
      .add(0.65);
    const groundPattern = pow(max(float(0.0001), vEdge), float(1.15)).mul(runeDash);

    const centered = uvCoord.sub(0.5).mul(2.0);
    const dist = centered.length();
    const starCore = pow(max(float(0.0001), dist.oneMinus().clamp(0, 1)), float(2.8));
    const rayH = pow(max(float(0.0001), abs(centered.y).mul(4.2).oneMinus().clamp(0, 1)), float(2.2)).mul(
      max(float(0.0001), abs(centered.x).oneMinus().clamp(0, 1)),
    );
    const rayV = pow(max(float(0.0001), abs(centered.x).mul(4.2).oneMinus().clamp(0, 1)), float(2.2)).mul(
      max(float(0.0001), abs(centered.y).oneMinus().clamp(0, 1)),
    );
    const starFlare = clamp(starCore.add(rayH.add(rayV).mul(0.85)), float(0), float(1));

    const ndv = clamp(abs(normalView.dot(positionViewDirection)), float(0), float(1));
    const beamPattern = pow(max(float(0.0001), ndv), float(1.25))
      .mul(pow(max(float(0.0001), vEdge), float(0.9)))
      .mul(pow(max(float(0.0001), uEdge), float(0.45)))
      .mul(
        sin(uvCoord.y.mul(18.0).sub(clock.mul(3.2)))
          .mul(0.35)
          .add(0.55),
      )
      .mul(0.48);
    const crownMask = select(
      spinFlow.y.greaterThan(0.01),
      starFlare.mul(sin(riseCycle.mul(Math.PI)).clamp(0, 1)),
      select(this.aspect === 4 ? seed.lessThan(0.05) : float(0).greaterThan(1), beamPattern, starFlare),
    );

    const fresnelFold = pow(max(float(0.0001), ndv.oneMinus()), float(1.8)).mul(this.aspect === 2 ? 0.55 : 0.25);

    const breath = sin(clock.mul(1.6).add(seed.mul(TAU)))
      .mul(0.16)
      .add(0.84);
    const hdrBoost = float(1.38).add(fresnelFold);
    material.colorNode = baseColor.mul(hdrBoost);
    material.opacityNode = select(
      isRibbon,
      ribbonPattern.mul(0.74),
      select(isGround, groundPattern.mul(0.78), crownMask.mul(0.84)),
    ).mul(breath);
    return material;
  }

  private createHavocSplinterMaterial(instanced: boolean): MeshStandardNodeMaterial {
    const material = new LocalSpaceStandardNodeMaterial(instanced, {
      roughness: 0.38,
      metalness: 0.28,
    });
    const instancePhase = instanced ? attribute<"float">("wonderPhase", "float").add(hash(instanceIndex)) : this.phase;
    const seed = attribute<"float">("auraSeed", "float");
    const clock = time.add(instancePhase.mul(TAU));
    const orbitAngle = clock.mul(0.45);
    const c = cos(orbitAngle);
    const s = sin(orbitAngle);
    const rx = positionGeometry.x.mul(c).sub(positionGeometry.z.mul(s));
    const rz = positionGeometry.x.mul(s).add(positionGeometry.z.mul(c));
    const bob = sin(clock.mul(1.9).add(seed.mul(TAU))).mul(0.045);
    material.positionNode = vec3(rx, positionGeometry.y.add(bob), rz);

    const ndv = clamp(abs(normalView.dot(positionViewDirection)), float(0), float(1));
    const rim = pow(max(float(0.0001), ndv.oneMinus()), float(2.1));
    const emerald = new Color(WONDER_ASPECT_COLORS[3].primary);
    const crimson = new Color(WONDER_ASPECT_COLORS[3].secondary);
    const rimMix = sin(clock.mul(2.1).add(seed.mul(TAU)))
      .mul(0.5)
      .add(0.5);
    material.colorNode = vec3(0.08, 0.07, 0.1);
    material.emissiveNode = mix(vec3(emerald.r, emerald.g, emerald.b), vec3(crimson.r, crimson.g, crimson.b), rimMix)
      .mul(rim)
      .mul(2.1);
    return material;
  }
}

interface AuraBufferBuilder {
  positions: number[];
  normals: number[];
  uvs: number[];
  layers: number[];
  seeds: number[];
  colors: number[];
  spins: number[];
  indices: number[];
}

function createAuraBuilder(): AuraBufferBuilder {
  return { positions: [], normals: [], uvs: [], layers: [], seeds: [], colors: [], spins: [], indices: [] };
}

function finalizeAuraBuilder(builder: AuraBufferBuilder): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(builder.positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(builder.normals, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(builder.uvs, 2));
  geometry.setAttribute("auraLayer", new Float32BufferAttribute(builder.layers, 1));
  geometry.setAttribute("auraSeed", new Float32BufferAttribute(builder.seeds, 1));
  geometry.setAttribute("auraColor", new Float32BufferAttribute(builder.colors, 3));
  geometry.setAttribute("auraSpin", new Float32BufferAttribute(builder.spins, 2));
  geometry.setIndex(builder.indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function addHelicalRibbon(
  builder: AuraBufferBuilder,
  options: {
    segments: number;
    turns: number;
    startAngle: number;
    yStart: number;
    yEnd: number;
    rStart: number;
    rEnd: number;
    bandWidth: number;
    colorA: Color;
    colorB: Color;
    spinSpeed: number;
    seed: number;
  },
): void {
  const { segments, turns, startAngle, yStart, yEnd, rStart, rEnd, bandWidth, colorA, colorB, spinSpeed, seed } =
    options;
  const base = builder.positions.length / 3;
  const color = new Color();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = startAngle + t * turns * TAU;
    const radius = rStart + (rEnd - rStart) * t;
    const yCenter = yStart + (yEnd - yStart) * t;
    const nx = Math.cos(angle);
    const nz = Math.sin(angle);
    color.copy(colorA).lerp(colorB, t);
    for (let side = 0; side < 2; side++) {
      const v = side;
      const offset = (side === 0 ? -0.5 : 0.5) * bandWidth;
      builder.positions.push(nx * radius, yCenter + offset, nz * radius);
      builder.normals.push(nx, 0, nz);
      builder.uvs.push(t, v);
      builder.layers.push(0);
      builder.seeds.push(seed);
      builder.colors.push(color.r, color.g, color.b);
      builder.spins.push(spinSpeed, 0);
    }
  }
  for (let i = 0; i < segments; i++) {
    const a = base + i * 2;
    builder.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}

function addFlatRing(
  builder: AuraBufferBuilder,
  options: {
    segments: number;
    y: number;
    innerR: number;
    outerR: number;
    color: Color;
    spinSpeed: number;
    seed: number;
    layer: number;
    tiltX?: number;
    tiltZ?: number;
  },
): void {
  const { segments, y, innerR, outerR, color, spinSpeed, seed, layer, tiltX = 0, tiltZ = 0 } = options;
  const base = builder.positions.length / 3;
  const cosX = Math.cos(tiltX);
  const sinX = Math.sin(tiltX);
  const cosZ = Math.cos(tiltZ);
  const sinZ = Math.sin(tiltZ);
  const transform = (px: number, py: number, pz: number): [number, number, number] => {
    const y1 = py * cosX - pz * sinX;
    const z1 = py * sinX + pz * cosX;
    const x2 = px * cosZ - y1 * sinZ;
    const y2 = px * sinZ + y1 * cosZ;
    return [x2, y2 + y, z1];
  };

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = t * TAU;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    for (const [r, v] of [
      [innerR, 0],
      [outerR, 1],
    ] as const) {
      const [px, py, pz] = transform(ca * r, 0, sa * r);
      builder.positions.push(px, py, pz);
      builder.normals.push(0, 1, 0);
      builder.uvs.push(t, v);
      builder.layers.push(layer);
      builder.seeds.push(seed);
      builder.colors.push(color.r, color.g, color.b);
      builder.spins.push(spinSpeed, 0);
    }
  }
  for (let i = 0; i < segments; i++) {
    const a = base + i * 2;
    builder.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}

function addCrossedGlint(
  builder: AuraBufferBuilder,
  options: {
    x: number;
    y: number;
    z: number;
    size: number;
    color: Color;
    spinSpeed: number;
    riseSpeed: number;
    seed: number;
  },
): void {
  const { x, y, z, size, color, spinSpeed, riseSpeed, seed } = options;
  for (const plane of [0, 1]) {
    const base = builder.positions.length / 3;
    for (const [dx, dy, u, v] of [
      [-1, -1, 0, 0],
      [1, -1, 1, 0],
      [-1, 1, 0, 1],
      [1, 1, 1, 1],
    ] as const) {
      builder.positions.push(x + (plane === 0 ? dx * size : 0), y + dy * size, z + (plane === 1 ? dx * size : 0));
      builder.normals.push(plane === 1 ? 1 : 0, 0, plane === 0 ? 1 : 0);
      builder.uvs.push(u, v);
      builder.layers.push(2);
      builder.seeds.push(seed);
      builder.colors.push(color.r, color.g, color.b);
      builder.spins.push(spinSpeed, riseSpeed);
    }
    builder.indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
}

function addMagmaVein(
  builder: AuraBufferBuilder,
  options: {
    angle: number;
    rStart: number;
    rEnd: number;
    width: number;
    y: number;
    colorInner: Color;
    colorOuter: Color;
    seed: number;
  },
): void {
  const { angle, rStart, rEnd, width, y, colorInner, colorOuter, seed } = options;
  const steps = 6;
  const base = builder.positions.length / 3;
  const color = new Color();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = rStart + (rEnd - rStart) * t;
    const jag = Math.sin(t * Math.PI * 3 + seed * 19) * 0.08 * t;
    const a = angle + jag;
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const px = -Math.sin(a);
    const pz = Math.cos(a);
    const halfW = width * (1 - t * 0.65);
    color.copy(colorInner).lerp(colorOuter, t);
    for (const [side, v] of [
      [-1, 0],
      [1, 1],
    ] as const) {
      builder.positions.push(cx + px * side * halfW, y, cz + pz * side * halfW);
      builder.normals.push(0, 1, 0);
      builder.uvs.push(t, v);
      builder.layers.push(1);
      builder.seeds.push(seed);
      builder.colors.push(color.r, color.g, color.b);
      builder.spins.push(0, 0);
    }
  }
  for (let i = 0; i < steps; i++) {
    const a = base + i * 2;
    builder.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}

function addConduitBeam(builder: AuraBufferBuilder, top: number, colorBase: Color, colorTip: Color): void {
  const segments = 12;
  const base = builder.positions.length / 3;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = t * TAU;
    const nx = Math.cos(angle);
    const nz = Math.sin(angle);
    const rBot = 0.115;
    const rTop = 0.068;
    builder.positions.push(nx * rBot, 0.08, nz * rBot);
    builder.normals.push(nx, 0, nz);
    builder.uvs.push(t, 0);
    builder.layers.push(2);
    builder.seeds.push(0.01);
    builder.colors.push(colorBase.r, colorBase.g, colorBase.b);
    builder.spins.push(0.25, 0);

    builder.positions.push(nx * rTop, top + 0.24, nz * rTop);
    builder.normals.push(nx, 0, nz);
    builder.uvs.push(t, 1);
    builder.layers.push(2);
    builder.seeds.push(0.01);
    builder.colors.push(colorTip.r, colorTip.g, colorTip.b);
    builder.spins.push(0.25, 0);
  }
  for (let i = 0; i < segments; i++) {
    const a = base + i * 2;
    builder.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}

function addConstellationThread(
  builder: AuraBufferBuilder,
  from: Vector3,
  to: Vector3,
  color: Color,
  seed: number,
): void {
  const base = builder.positions.length / 3;
  const halfH = 0.012;
  for (const [point, u] of [
    [from, 0],
    [to, 1],
  ] as const) {
    for (const [dy, v] of [
      [-halfH, 0],
      [halfH, 1],
    ] as const) {
      builder.positions.push(point.x, point.y + dy, point.z);
      builder.normals.push(0, 1, 0);
      builder.uvs.push(u, v);
      builder.layers.push(0);
      builder.seeds.push(seed);
      builder.colors.push(color.r, color.g, color.b);
      builder.spins.push(0.18, 0);
    }
  }
  builder.indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
}

function buildAspectAuraGeometry(aspect: AspectId, top: number): BufferGeometry {
  const builder = createAuraBuilder();
  const palette = WONDER_ASPECT_COLORS[aspect];
  const primary = new Color(palette.primary);
  const secondary = new Color(palette.secondary);
  const hot = new Color(palette.hot);
  const tierScale = Math.min(1, Math.max(0.58, top / 2.2));
  const bandScale = Math.min(1, Math.max(0.62, top / 2.0));

  if (aspect === 1) {
    addHelicalRibbon(builder, {
      segments: 34,
      turns: 1.5,
      startAngle: 0,
      yStart: top * 0.12,
      yEnd: top * 1.02,
      rStart: 0.66,
      rEnd: 0.42,
      bandWidth: 0.22 * bandScale,
      colorA: secondary,
      colorB: hot,
      spinSpeed: 0.55,
      seed: 0.13,
    });
    addHelicalRibbon(builder, {
      segments: 30,
      turns: 1.35,
      startAngle: Math.PI,
      yStart: top * 0.18,
      yEnd: top * 0.96,
      rStart: 0.58,
      rEnd: 0.36,
      bandWidth: 0.16 * bandScale,
      colorA: primary,
      colorB: secondary,
      spinSpeed: 0.42,
      seed: 0.61,
    });
    addFlatRing(builder, {
      segments: 32,
      y: 0.045,
      innerR: 0.72,
      outerR: 0.92,
      color: primary,
      spinSpeed: 0.24,
      seed: 0.25,
      layer: 1,
    });
    addFlatRing(builder, {
      segments: 24,
      y: top + 0.06,
      innerR: 0.22 * tierScale,
      outerR: 0.38 * tierScale,
      color: hot,
      spinSpeed: -0.38,
      seed: 0.45,
      layer: 1,
      tiltX: Math.PI * 0.42,
    });
    addCrossedGlint(builder, {
      x: 0,
      y: top + 0.04,
      z: 0,
      size: 0.34 * tierScale,
      color: hot,
      spinSpeed: 0.15,
      riseSpeed: 0,
      seed: 0.2,
    });
    for (let i = 0; i < 14; i++) {
      const a = i * 2.399963;
      const r = 0.28 + 0.36 * ((i * 0.618) % 1);
      addCrossedGlint(builder, {
        x: Math.cos(a) * r,
        y: top * (0.28 + 0.58 * ((i * 0.37) % 1)),
        z: Math.sin(a) * r,
        size: 0.045 * bandScale,
        color: i % 2 === 0 ? hot : primary,
        spinSpeed: 0.3,
        riseSpeed: 0.14 * tierScale,
        seed: (i * 0.317) % 1,
      });
    }
  } else if (aspect === 2) {
    for (let curtain = 0; curtain < 3; curtain++) {
      addHelicalRibbon(builder, {
        segments: 28,
        turns: 1.15,
        startAngle: (curtain * TAU) / 3,
        yStart: top * (0.16 + curtain * 0.06),
        yEnd: top * 1.06,
        rStart: 0.64,
        rEnd: 0.44,
        bandWidth: 0.28 * bandScale,
        colorA: primary,
        colorB: secondary,
        spinSpeed: 0.28 * (curtain % 2 === 0 ? 1 : -0.75),
        seed: curtain * 0.31,
      });
    }
    addFlatRing(builder, {
      segments: 28,
      y: 0.04,
      innerR: 0.58,
      outerR: 0.84,
      color: secondary,
      spinSpeed: 0.16,
      seed: 0.4,
      layer: 1,
    });
    addFlatRing(builder, {
      segments: 24,
      y: top + 0.04,
      innerR: 0.36 * tierScale,
      outerR: 0.46 * tierScale,
      color: hot,
      spinSpeed: 0.32,
      seed: 0.55,
      layer: 1,
      tiltX: 0.48,
      tiltZ: 0.25,
    });
    addFlatRing(builder, {
      segments: 24,
      y: top + 0.06,
      innerR: 0.34 * tierScale,
      outerR: 0.44 * tierScale,
      color: secondary,
      spinSpeed: -0.26,
      seed: 0.85,
      layer: 1,
      tiltX: -0.45,
      tiltZ: -0.22,
    });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const r = 0.52 + 0.24 * ((i * 0.53) % 1);
      addCrossedGlint(builder, {
        x: Math.cos(a) * r,
        y: top * (0.25 + 0.68 * ((i * 0.41) % 1)),
        z: Math.sin(a) * r,
        size: 0.075 * bandScale,
        color: i % 2 === 0 ? hot : secondary,
        spinSpeed: 0.22,
        riseSpeed: 0,
        seed: (i * 0.27) % 1,
      });
    }
  } else if (aspect === 3) {
    addHelicalRibbon(builder, {
      segments: 34,
      turns: 1.7,
      startAngle: 0,
      yStart: top * 0.14,
      yEnd: top * 0.94,
      rStart: 0.68,
      rEnd: 0.48,
      bandWidth: 0.26 * bandScale,
      colorA: primary,
      colorB: primary,
      spinSpeed: 0.85,
      seed: 0.19,
    });
    addHelicalRibbon(builder, {
      segments: 30,
      turns: 1.5,
      startAngle: Math.PI * 0.8,
      yStart: top * 0.1,
      yEnd: top * 0.88,
      rStart: 0.56,
      rEnd: 0.42,
      bandWidth: 0.22 * bandScale,
      colorA: secondary,
      colorB: secondary,
      spinSpeed: -0.68,
      seed: 0.73,
    });
    for (let vein = 0; vein < 6; vein++) {
      addMagmaVein(builder, {
        angle: (vein / 6) * TAU + 0.22,
        rStart: 0.24,
        rEnd: 0.92,
        width: 0.09,
        y: 0.036,
        colorInner: hot,
        colorOuter: secondary,
        seed: vein * 0.17,
      });
    }
    for (let i = 0; i < 12; i++) {
      const a = i * 2.399963;
      const r = 0.3 + 0.34 * ((i * 0.71) % 1);
      addCrossedGlint(builder, {
        x: Math.cos(a) * r,
        y: top * (0.3 + 0.6 * ((i * 0.33) % 1)),
        z: Math.sin(a) * r,
        size: 0.06 * bandScale,
        color: i % 2 === 0 ? primary : secondary,
        spinSpeed: 0.65,
        riseSpeed: 0.19 * tierScale,
        seed: (i * 0.43) % 1,
      });
    }
  } else {
    addFlatRing(builder, {
      segments: 32,
      y: top * 0.56,
      innerR: 0.58 + 0.04 * tierScale,
      outerR: 0.68 + 0.05 * tierScale,
      color: primary,
      spinSpeed: 0.42,
      seed: 0.12,
      layer: 0,
      tiltX: 0.52,
      tiltZ: 0.22,
    });
    addFlatRing(builder, {
      segments: 32,
      y: top * 0.6,
      innerR: 0.61 + 0.05 * tierScale,
      outerR: 0.71 + 0.05 * tierScale,
      color: secondary,
      spinSpeed: -0.34,
      seed: 0.48,
      layer: 0,
      tiltX: -0.58,
      tiltZ: 0.28,
    });
    addFlatRing(builder, {
      segments: 28,
      y: top * 0.74,
      innerR: 0.46 * tierScale,
      outerR: 0.55 * tierScale,
      color: hot,
      spinSpeed: 0.55,
      seed: 0.77,
      layer: 0,
      tiltX: 0.26,
      tiltZ: -0.44,
    });
    addFlatRing(builder, {
      segments: 28,
      y: 0.042,
      innerR: 0.54,
      outerR: 0.76,
      color: primary,
      spinSpeed: 0.18,
      seed: 0.31,
      layer: 1,
    });
    addConduitBeam(builder, top, primary, secondary);
    const starPoints: Vector3[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const r = 0.56 + (i % 2) * 0.16;
      const py = top * (0.42 + (i % 3) * 0.2);
      const pos = new Vector3(Math.cos(a) * r, py, Math.sin(a) * r);
      starPoints.push(pos);
      addCrossedGlint(builder, {
        x: pos.x,
        y: pos.y,
        z: pos.z,
        size: 0.068 * bandScale,
        color: hot,
        spinSpeed: 0.18,
        riseSpeed: 0,
        seed: 0.2 + i * 0.09,
      });
    }
    for (let i = 0; i < starPoints.length; i++) {
      addConstellationThread(builder, starPoints[i]!, starPoints[(i + 1) % starPoints.length]!, hot, 0.2 + i * 0.08);
    }
  }

  return finalizeAuraBuilder(builder);
}

function buildHavocSplintersGeometry(top: number): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const seeds: number[] = [];
  const count = 10;

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TAU + 0.3;
    const radius = 0.64 + (i % 3) * 0.09;
    const y = top * (0.3 + ((i * 0.37) % 0.56));
    const sx = 0.045 + (i % 3) * 0.015;
    const sy = 0.085 + (i % 2) * 0.035;
    const shard = new OctahedronGeometry(1, 0).scale(sx, sy, sx * 0.85);
    shard.rotateX(i * 0.7).rotateZ(i * 0.5);
    shard.translate(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    const flat = shard.index ? shard.toNonIndexed() : shard;
    flat.computeVertexNormals();
    const pos = flat.getAttribute("position");
    const norm = flat.getAttribute("normal");
    const seed = (i * 0.61803398875) % 1;
    for (let v = 0; v < pos.count; v++) {
      positions.push(pos.getX(v), pos.getY(v), pos.getZ(v));
      normals.push(norm.getX(v), norm.getY(v), norm.getZ(v));
      seeds.push(seed);
    }
    if (flat !== shard) flat.dispose();
    shard.dispose();
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("auraSeed", new Float32BufferAttribute(seeds, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

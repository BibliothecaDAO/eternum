import { FLAT_EFFECT, VOLUME_EFFECT } from "../materials/effect-sides";
import type Node from "three/src/nodes/core/Node.js";
import {
  AdditiveBlending,
  BufferGeometry,
  CustomBlending,
  CylinderGeometry,
  DstColorFactor,
  Float32BufferAttribute,
  Group,
  Mesh,
  NormalBlending,
  OneFactor,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
  type Blending,
  type Camera,
} from "three";
import {
  atan,
  color,
  float,
  mix,
  mx_noise_float,
  normalView,
  positionGeometry,
  positionLocal,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

import type { SceneLight } from "../scene-light";
import { tint } from "../utils/tint";

const AIM_TMP = new Vector3();

function createTubeGeometry(near: number, far: number): BufferGeometry {
  const geometry = new CylinderGeometry(far, near, 1, 40, 40, true);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, 0.5);
  return geometry;
}

function createVolumeMaterial(name: string, blending: Blending): MeshBasicNodeMaterial {
  return new MeshBasicNodeMaterial({ ...VOLUME_EFFECT, name, blending });
}

const along = positionGeometry.z;
const around = positionGeometry.xy.normalize();
const facing = normalView.z.abs();

function turbulence(domain: Node<"vec3">): Node<"float"> {
  const coarse = mx_noise_float(domain);
  const middle = mx_noise_float(domain.mul(2.1).add(coarse.mul(0.7)));
  const fine = mx_noise_float(domain.mul(4.6).add(middle.mul(0.5)));
  return coarse.mul(0.55).add(middle.mul(0.3)).add(fine.mul(0.15)).mul(0.5).add(0.5);
}

function blackBody(temperature: Node<"float">): Node<"vec3"> {
  const ember = mix(color("#7a0d05"), color("#ff4a0c"), smoothstep(0.1, 0.42, temperature));
  const body = mix(ember, color("#ffb21e"), smoothstep(0.4, 0.7, temperature));
  return mix(body, color("#fff3c4"), smoothstep(0.72, 1, temperature));
}

class FedPower {
  public readonly node = uniform(0);
  private fed = false;

  constructor(
    private readonly riseSeconds: number,
    private readonly fallSeconds: number,
  ) {}

  public feed(): void {
    this.fed = true;
  }

  public advance(deltaSeconds: number): boolean {
    const rate = this.fed ? deltaSeconds / this.riseSeconds : -deltaSeconds / this.fallSeconds;
    this.node.value = Math.min(1, Math.max(0, this.node.value + rate));
    this.fed = false;
    return this.node.value > 0;
  }

  public get value(): number {
    return this.node.value;
  }

  public reset(): void {
    this.fed = false;
    this.node.value = 0;
  }
}

export class FireJet {
  public readonly group = new Group();
  private readonly time = uniform(0);
  private readonly power = new FedPower(0.14, 0.3);
  private readonly meshes: Mesh[];

  constructor() {
    const flow = vec3(around.x.mul(1.2), around.y.mul(1.2), along.mul(3.4).sub(this.time.mul(2.8)));
    const field = turbulence(flow.mul(1.5));
    const bodyFade = smoothstep(0, 0.07, along).mul(smoothstep(0.82, 1, along).oneMinus());
    const lick = mx_noise_float(vec3(around.x.mul(1.4), around.y.mul(1.4), along.mul(2.4).sub(this.time.mul(2.1))));
    const licked = positionLocal.add(vec3(around.x, around.y, float(0)).mul(lick.mul(along).mul(0.07)));

    const body = createVolumeMaterial("rigged-fire-body", NormalBlending);
    const erosion = mix(float(0.2), float(0.7), along.pow(1.3));
    const density = smoothstep(erosion, erosion.add(0.2), field.add(along.oneMinus().mul(0.22)));
    const temperature = along.oneMinus().mul(0.62).add(field.mul(0.5));
    body.positionNode = licked;
    body.colorNode = blackBody(temperature).mul(1.25);
    body.opacityNode = density
      .mul(smoothstep(0.04, 0.5, facing))
      .mul(bodyFade)
      .mul(this.power.node)
      .clamp(0, 1);

    const core = createVolumeMaterial("rigged-fire-core", AdditiveBlending);
    core.positionNode = licked;
    core.colorNode = blackBody(along.oneMinus().mul(0.5).add(0.55));
    core.opacityNode = facing
      .pow(1.6)
      .mul(along.oneMinus().pow(1.4))
      .mul(field.mul(0.5).add(0.5))
      .mul(bodyFade)
      .mul(this.power.node)
      .clamp(0, 1);

    this.meshes = [new Mesh(createTubeGeometry(0.035, 0.27), body), new Mesh(createTubeGeometry(0.02, 0.13), core)];
    this.meshes[0].renderOrder = 32;
    this.meshes[1].renderOrder = 33;
    for (const mesh of this.meshes) mesh.frustumCulled = false;
    this.group.add(...this.meshes);
    this.group.visible = false;
  }

  public burn(mouth: Readonly<Vector3>, direction: Readonly<Vector3>, length: number): void {
    this.power.feed();
    this.group.position.copy(mouth);
    this.group.lookAt(AIM_TMP.copy(mouth).add(direction));
    this.group.scale.setScalar(length);
  }

  public update(deltaSeconds: number): void {
    this.time.value += deltaSeconds;
    this.group.visible = this.power.advance(deltaSeconds);
  }

  public stop(): void {
    this.power.reset();
    this.group.visible = false;
  }

  public dispose(): void {
    this.group.removeFromParent();
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      (mesh.material as MeshBasicNodeMaterial).dispose();
    }
  }
}

export interface SpellColours {
  readonly halo: string;
  readonly body: string;
  readonly core: string;
}

export class GlowOrb {
  public readonly group = new Group();
  private readonly power = new FedPower(0.12, 0.22);
  private readonly meshes: Mesh[];

  constructor(colours: SpellColours) {
    const geometry = new SphereGeometry(1, 24, 16);
    const glow = createVolumeMaterial("rigged-orb-glow", AdditiveBlending);
    glow.colorNode = tint(colours.halo);
    glow.opacityNode = facing.pow(2.4).mul(0.55).mul(this.power.node);
    const heart = createVolumeMaterial("rigged-orb-heart", AdditiveBlending);
    heart.colorNode = mix(tint(colours.body), tint(colours.core), facing.pow(2));
    heart.opacityNode = facing.pow(1.5).mul(this.power.node);

    this.meshes = [new Mesh(geometry, glow), new Mesh(geometry, heart)];
    this.meshes[1].scale.setScalar(0.42);
    for (const mesh of this.meshes) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 33;
    }
    this.group.add(...this.meshes);
    this.group.visible = false;
  }

  public shine(position: Readonly<Vector3>, radius: number): void {
    this.power.feed();
    this.group.position.copy(position);
    this.group.scale.setScalar(radius);
  }

  public update(deltaSeconds: number): void {
    this.group.visible = this.power.advance(deltaSeconds);
  }

  public stop(): void {
    this.power.reset();
    this.group.visible = false;
  }

  public dispose(): void {
    this.group.removeFromParent();
    this.meshes[0].geometry.dispose();
    for (const mesh of this.meshes) (mesh.material as MeshBasicNodeMaterial).dispose();
  }
}

export class NovaBeam {
  public readonly group = new Group();
  private readonly time = uniform(0);
  private readonly power = new FedPower(0.07, 0.2);
  private readonly meshes: Mesh[];

  constructor(colours: SpellColours) {
    const stream = mx_noise_float(vec3(around.x.mul(2.2), around.y.mul(2.2), along.mul(5).sub(this.time.mul(9))))
      .mul(0.5)
      .add(0.5);
    const ends = smoothstep(0, 0.04, along).mul(smoothstep(0.96, 1, along).oneMinus());
    const angle = atan(around.y, around.x);
    const coils = smoothstep(
      0.8,
      1,
      sin(angle.mul(2).add(along.mul(30)).sub(this.time.mul(15)))
        .mul(0.5)
        .add(0.5),
    );
    const rings = smoothstep(
      0.84,
      1,
      sin(along.mul(44).sub(this.time.mul(32)))
        .mul(0.5)
        .add(0.5),
    );

    const halo = createVolumeMaterial("rigged-beam-halo", AdditiveBlending);
    halo.colorNode = tint(colours.halo);
    halo.opacityNode = facing.pow(2.2).mul(0.32).mul(ends).mul(this.power.node);

    const sheath = createVolumeMaterial("rigged-beam-sheath", AdditiveBlending);
    sheath.colorNode = mix(mix(tint(colours.body), tint(colours.core), stream.pow(3)), tint(colours.halo), coils);
    sheath.opacityNode = facing
      .oneMinus()
      .pow(1.3)
      .mul(stream.mul(0.75).add(0.25))
      .add(coils.mul(0.8))
      .mul(ends)
      .mul(this.power.node)
      .clamp(0, 1);

    const shock = createVolumeMaterial("rigged-beam-shock", AdditiveBlending);
    shock.colorNode = mix(tint(colours.body), tint(colours.core), rings);
    shock.opacityNode = rings.mul(facing.oneMinus().pow(0.7)).mul(0.9).mul(ends).mul(this.power.node);

    const rod = createVolumeMaterial("rigged-beam-rod", AdditiveBlending);
    rod.colorNode = tint(colours.core);
    rod.opacityNode = facing.pow(2.6).mul(ends).mul(this.power.node);

    this.meshes = [
      new Mesh(createTubeGeometry(0.2, 0.2), halo),
      new Mesh(createTubeGeometry(0.1, 0.1), sheath),
      new Mesh(createTubeGeometry(0.17, 0.17), shock),
      new Mesh(createTubeGeometry(0.045, 0.045), rod),
    ];
    for (const mesh of this.meshes) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 32;
    }
    this.group.add(...this.meshes);
    this.group.visible = false;
  }

  public hold(from: Readonly<Vector3>, to: Readonly<Vector3>, width: number): void {
    this.power.feed();
    this.group.position.copy(from);
    this.group.lookAt(to);
    this.group.scale.set(width, width, from.distanceTo(to));
  }

  public update(deltaSeconds: number): void {
    this.time.value += deltaSeconds;
    this.group.visible = this.power.advance(deltaSeconds);
  }

  public stop(): void {
    this.power.reset();
    this.group.visible = false;
  }

  public dispose(): void {
    this.group.removeFromParent();
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      (mesh.material as MeshBasicNodeMaterial).dispose();
    }
  }
}

const ARC_TRUNKS = 4;
const ARC_FILAMENTS = 7;
const ARC_POINTS = 20;
const ARC_RESTRIKES_PER_SECOND = 16;
const ARC_LAYERS = [
  { width: 0.13, core: 0 },
  { width: 0.034, core: 1 },
] as const;
const ARC_VERTICES = ARC_LAYERS.length * ARC_FILAMENTS * (ARC_POINTS - 1) * 6;

const AXIS_TMP = new Vector3();
const SIDE_TMP = new Vector3();
const UP_TMP = new Vector3();
const VIEW_TMP = new Vector3();
const POINT_A = new Vector3();
const EDGE_A = new Vector3();
const EDGE_B = new Vector3();
const CORNER_0 = new Vector3();
const CORNER_1 = new Vector3();
const CORNER_2 = new Vector3();
const CORNER_3 = new Vector3();
const WORLD_UP = new Vector3(0, 1, 0);

export class LightningArc {
  public readonly mesh: Mesh;
  private readonly power = new FedPower(0.03, 0.14);
  private readonly positions = new Float32BufferAttribute(new Float32Array(ARC_VERTICES * 3), 3);
  private readonly path: Vector3[] = Array.from({ length: ARC_POINTS }, () => new Vector3());
  private secondsToRestrike = 0;

  constructor(colours: SpellColours) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("uv", new Float32BufferAttribute(createArcCoordinates(), 2));
    const material = new MeshBasicNodeMaterial({
      ...FLAT_EFFECT,
      name: "rigged-lightning",
      blending: AdditiveBlending,
    });
    const across = uv().x.mul(2).sub(1).abs().oneMinus();
    const core = uv().y;
    material.colorNode = mix(mix(tint(colours.halo), tint(colours.body), across.pow(2)), tint(colours.core), core);
    material.opacityNode = mix(across.pow(2).mul(0.6), across.pow(0.8), core).mul(this.power.node);
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 33;
    this.mesh.visible = false;
  }

  public strike(
    from: Readonly<Vector3>,
    to: Readonly<Vector3>,
    camera: Camera,
    spread: number,
    deltaSeconds: number,
  ): void {
    this.power.feed();
    this.secondsToRestrike -= deltaSeconds;
    if (this.secondsToRestrike > 0) return;
    this.secondsToRestrike = 1 / ARC_RESTRIKES_PER_SECOND;
    this.restrike(from, to, camera, spread);
  }

  public update(deltaSeconds: number): void {
    this.mesh.visible = this.power.advance(deltaSeconds);
  }

  public stop(): void {
    this.power.reset();
    this.secondsToRestrike = 0;
    this.mesh.visible = false;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }

  private restrike(from: Readonly<Vector3>, to: Readonly<Vector3>, camera: Camera, spread: number): void {
    AXIS_TMP.copy(to).sub(from).normalize();
    SIDE_TMP.crossVectors(AXIS_TMP, WORLD_UP).normalize();
    UP_TMP.crossVectors(SIDE_TMP, AXIS_TMP);
    camera.getWorldPosition(VIEW_TMP);
    let vertex = 0;
    for (const layer of ARC_LAYERS) {
      for (let filament = 0; filament < ARC_FILAMENTS; filament++) {
        this.kinkPath(from, to, spread, filament);
        for (let point = 0; point < ARC_POINTS - 1; point++) {
          vertex = this.writeSegment(vertex, this.path[point], this.path[point + 1], layer.width * spread * 4);
        }
      }
    }
    this.positions.needsUpdate = true;
  }

  private kinkPath(from: Readonly<Vector3>, to: Readonly<Vector3>, spread: number, filament: number): void {
    const random = seededRandom(filament * 7919 + Math.floor(performance.now() * ARC_RESTRIKES_PER_SECOND * 0.001));
    const fanAngle = (filament / ARC_FILAMENTS) * Math.PI * 2 + random() * 0.8;
    const branch = filament >= ARC_TRUNKS;
    const reach = branch ? 0.3 + random() * 0.4 : 1;
    let driftSide = 0;
    let driftUp = 0;
    for (let point = 0; point < ARC_POINTS; point++) {
      const progress = point / (ARC_POINTS - 1);
      const slack = branch ? progress * 1.5 : Math.sin(progress * Math.PI);
      driftSide += (random() - 0.5) * spread * 0.9;
      driftUp += (random() - 0.5) * spread * 0.9;
      const fan = spread * 0.35 * slack;
      this.path[point]
        .lerpVectors(from, to, progress * reach)
        .addScaledVector(SIDE_TMP, (driftSide + Math.cos(fanAngle) * fan) * slack)
        .addScaledVector(UP_TMP, (driftUp + Math.sin(fanAngle) * fan) * slack);
    }
  }

  private writeSegment(vertex: number, start: Vector3, end: Vector3, width: number): number {
    POINT_A.copy(end).sub(start);
    EDGE_A.copy(VIEW_TMP)
      .sub(start)
      .cross(POINT_A)
      .normalize()
      .multiplyScalar(width * 0.5);
    EDGE_B.copy(VIEW_TMP)
      .sub(end)
      .cross(POINT_A)
      .normalize()
      .multiplyScalar(width * 0.5);
    CORNER_0.copy(start).sub(EDGE_A);
    CORNER_1.copy(start).add(EDGE_A);
    CORNER_2.copy(end).sub(EDGE_B);
    CORNER_3.copy(end).add(EDGE_B);
    const corners = [CORNER_0, CORNER_1, CORNER_2, CORNER_3];
    for (const corner of [0, 1, 2, 2, 1, 3]) {
      this.positions.setXYZ(vertex++, corners[corner].x, corners[corner].y, corners[corner].z);
    }
    return vertex;
  }
}

function createArcCoordinates(): Float32Array {
  const coordinates = new Float32Array(ARC_VERTICES * 2);
  let index = 0;
  for (const layer of ARC_LAYERS) {
    for (let segment = 0; segment < ARC_FILAMENTS * (ARC_POINTS - 1); segment++) {
      for (const across of [0, 1, 0, 0, 1, 1]) {
        coordinates[index++] = across;
        coordinates[index++] = layer.core;
      }
    }
  }
  return coordinates;
}

function seededRandom(seed: number): () => number {
  let state = (seed >>> 0) + 0x9e3779b9;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 0x85ebca6b);
    state = Math.imul(state ^ (state >>> 13), 0xc2b2ae35);
    state ^= state >>> 16;
    return (state >>> 0) / 0xffffffff;
  };
}

export class GroundGlow {
  public readonly mesh: Mesh;
  private readonly time = uniform(0);
  private readonly power = new FedPower(0.08, 0.5);

  constructor(colours: SpellColours) {
    const geometry = new PlaneGeometry(2, 2);
    geometry.rotateX(-Math.PI / 2);
    const material = new MeshBasicNodeMaterial({
      ...FLAT_EFFECT,
      name: "rigged-ground-glow",
      blending: AdditiveBlending,
    });
    const centred = uv().sub(0.5).mul(2);
    const radius = centred.length();
    const fingers = turbulence(vec3(centred.x.mul(2.6), centred.y.mul(2.6), this.time.mul(0.9)));
    const reach = smoothstep(fingers.mul(0.75).add(0.25), float(0.05), radius);
    material.colorNode = mix(tint(colours.halo), tint(colours.core), radius.oneMinus().pow(2.5));
    material.opacityNode = reach.mul(fingers.mul(0.7).add(0.3)).mul(this.power.node).clamp(0, 1);
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 31;
    this.mesh.visible = false;
  }

  public burn(position: Readonly<Vector3>, radius: number): void {
    this.power.feed();
    this.mesh.position.copy(position);
    this.mesh.position.y += 0.03;
    this.mesh.scale.setScalar(radius);
  }

  public update(deltaSeconds: number): void {
    this.time.value += deltaSeconds;
    this.mesh.visible = this.power.advance(deltaSeconds);
  }

  public stop(): void {
    this.power.reset();
    this.mesh.visible = false;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }
}

export interface EffectLightLook {
  readonly colour: string;
  readonly intensity: number;
  readonly flicker: number;
  readonly poolStrength: number;
}

export class EffectLight {
  public readonly pool: Mesh;
  private readonly power = new FedPower(0.06, 0.25);

  constructor(
    private readonly look: EffectLightLook,
    private readonly sceneLight: SceneLight | null,
  ) {
    const geometry = new PlaneGeometry(2, 2);
    geometry.rotateX(-Math.PI / 2);
    const material = new MeshBasicNodeMaterial({
      ...FLAT_EFFECT,
      name: "rigged-ground-light",
      blending: CustomBlending,
    });
    material.blendSrc = DstColorFactor;
    material.blendDst = OneFactor;
    const falloff = uv().sub(0.5).mul(2).length().oneMinus().clamp(0, 1).pow(3);
    material.colorNode = tint(look.colour, look.poolStrength).mul(falloff).mul(this.power.node);
    this.pool = new Mesh(geometry, material);
    this.pool.frustumCulled = false;
    this.pool.renderOrder = 30;
    this.pool.visible = false;
  }

  public shine(position: Readonly<Vector3>, groundY: number, radius: number): void {
    this.power.feed();
    this.pool.position.set(position.x, groundY + 0.03, position.z);
    this.pool.scale.setScalar(radius);
    if (!this.sceneLight?.claim(this)) return;
    this.sceneLight.light.color.set(this.look.colour);
    this.sceneLight.light.position.copy(position);
  }

  public update(deltaSeconds: number): void {
    const active = this.power.advance(deltaSeconds);
    const lit = active && this.sceneLight?.isHeldBy(this) === true;
    this.pool.visible = active && !lit;
    if (lit) {
      this.sceneLight!.light.intensity =
        this.look.intensity * this.power.value * (1 - this.look.flicker * Math.random());
    } else this.sceneLight?.release(this);
  }

  public stop(): void {
    this.power.reset();
    this.pool.visible = false;
    this.sceneLight?.release(this);
  }

  public dispose(): void {
    this.stop();
    this.pool.removeFromParent();
    this.pool.geometry.dispose();
    (this.pool.material as MeshBasicNodeMaterial).dispose();
  }
}

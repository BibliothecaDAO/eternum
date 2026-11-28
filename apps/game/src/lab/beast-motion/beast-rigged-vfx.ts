import type Node from "three/src/nodes/core/Node.js";
import {
  AdditiveBlending,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  PointLight,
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

/**
 * Shader effects of the rigged beasts' attacks. The staging follows achrefelouafi's LinearAbilityCastingThreeJS (MIT):
 * a flame is a temperature, not a palette, and a column of light is read as a volume when its outside is weighted to
 * its rim and its inside to its axis. Its GLSL does not run on this renderer, so each effect is written here as nodes.
 */

const AIM_TMP = new Vector3();

/** A tube from z = 0 to z = 1, open at both ends, `near` wide at its start and `far` at its end. */
function createTubeGeometry(near: number, far: number): BufferGeometry {
  const geometry = new CylinderGeometry(far, near, 1, 40, 40, true);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, 0.5);
  return geometry;
}

function createEffectMaterial(name: string, blending: Blending): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.name = name;
  material.blending = blending;
  material.transparent = true;
  material.depthWrite = false;
  material.side = DoubleSide;
  return material;
}

/** How far along the tube a fragment is, 0 at its start and 1 at its end. */
const along = positionGeometry.z;
/** The direction a fragment lies in round the tube's axis: noise read on it has no seam. */
const around = positionGeometry.xy.normalize();
/** 1 where the tube's wall faces the camera, 0 at its silhouette. */
const facing = normalView.z.abs();

/** Three octaves of noise, each warped by the one before so the field curls instead of clouding; 0 to 1. */
function turbulence(domain: Node<"vec3">): Node<"float"> {
  const coarse = mx_noise_float(domain);
  const middle = mx_noise_float(domain.mul(2.1).add(coarse.mul(0.7)));
  const fine = mx_noise_float(domain.mul(4.6).add(middle.mul(0.5)));
  return coarse.mul(0.55).add(middle.mul(0.3)).add(fine.mul(0.15)).mul(0.5).add(0.5);
}

/** The colour a flame radiates at a temperature from 0, spent, to 1, the core: red, orange, yellow, white. */
function blackBody(temperature: Node<"float">): Node<"vec3"> {
  const ember = mix(color("#7a0d05"), color("#ff4a0c"), smoothstep(0.1, 0.42, temperature));
  const body = mix(ember, color("#ffb21e"), smoothstep(0.4, 0.7, temperature));
  return mix(body, color("#fff3c4"), smoothstep(0.72, 1, temperature));
}

/** A value that rises while it is fed and falls back when it is not: what keeps an effect alive only while cast. */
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

  /** Advances the value and says whether anything is left to draw. */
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

/**
 * A jet of fire: a burning body that erodes into tongues toward its end, round a white-hot core. Feed it every frame
 * it burns; left unfed it dies down by itself.
 */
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

    const body = createEffectMaterial("rigged-fire-body", NormalBlending);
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

    const core = createEffectMaterial("rigged-fire-core", AdditiveBlending);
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

  /** Burns this frame from `mouth` along `direction`, `length` long. */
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

  /** Puts the fire out at once. */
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

/** The colours of a school of magic: its glow, the body of its light, and its hottest point. */
export interface SpellColours {
  readonly halo: string;
  readonly body: string;
  readonly core: string;
}

/** A ball of light: a hot centre in a soft glow, for a spell held in a hand or burning where it lands. */
export class GlowOrb {
  public readonly group = new Group();
  private readonly power = new FedPower(0.12, 0.22);
  private readonly meshes: Mesh[];

  constructor(colours: SpellColours) {
    const geometry = new SphereGeometry(1, 24, 16);
    const glow = createEffectMaterial("rigged-orb-glow", AdditiveBlending);
    glow.colorNode = color(colours.halo);
    glow.opacityNode = facing.pow(2.4).mul(0.55).mul(this.power.node);
    const heart = createEffectMaterial("rigged-orb-heart", AdditiveBlending);
    heart.colorNode = mix(color(colours.body), color(colours.core), facing.pow(2));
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

  /** Shines this frame at `position`, `radius` wide. */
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

/**
 * A beam of light read as a volume: a wide glow, a hollow sheath brightest at its edges with light streaming down
 * it, and a rod at its heart brightest where the eye looks through its length.
 */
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
    // Two strands wound round the sheath, in the glow's colour so they do not dissolve into it.
    const coils = smoothstep(
      0.8,
      1,
      sin(angle.mul(2).add(along.mul(30)).sub(this.time.mul(15)))
        .mul(0.5)
        .add(0.5),
    );
    // A train of rings running down the beam: a function of the clock alone, so nothing is queued.
    const rings = smoothstep(
      0.84,
      1,
      sin(along.mul(44).sub(this.time.mul(32)))
        .mul(0.5)
        .add(0.5),
    );

    const halo = createEffectMaterial("rigged-beam-halo", AdditiveBlending);
    halo.colorNode = color(colours.halo);
    halo.opacityNode = facing.pow(2.2).mul(0.32).mul(ends).mul(this.power.node);

    const sheath = createEffectMaterial("rigged-beam-sheath", AdditiveBlending);
    sheath.colorNode = mix(mix(color(colours.body), color(colours.core), stream.pow(3)), color(colours.halo), coils);
    sheath.opacityNode = facing
      .oneMinus()
      .pow(1.3)
      .mul(stream.mul(0.75).add(0.25))
      .add(coils.mul(0.8))
      .mul(ends)
      .mul(this.power.node)
      .clamp(0, 1);

    const shock = createEffectMaterial("rigged-beam-shock", AdditiveBlending);
    shock.colorNode = mix(color(colours.body), color(colours.core), rings);
    shock.opacityNode = rings.mul(facing.oneMinus().pow(0.7)).mul(0.9).mul(ends).mul(this.power.node);

    const rod = createEffectMaterial("rigged-beam-rod", AdditiveBlending);
    rod.colorNode = color(colours.core);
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

  /** Holds the beam this frame between two points, `width` across. */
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

/** The filaments that run the whole way; the ones after them are branches that die out on the way. */
const ARC_TRUNKS = 4;
const ARC_FILAMENTS = 7;
const ARC_POINTS = 20;
const ARC_RESTRIKES_PER_SECOND = 16;
/** A filament is drawn twice: a wide soft glow, then the thin hot line on top, so the glow follows every kink. */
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
const POINT_B = new Vector3();
const EDGE_A = new Vector3();
const EDGE_B = new Vector3();
const WORLD_UP = new Vector3(0, 1, 0);

/**
 * Lightning between two points: a few filaments fanned round the line, kinked sharply and struck anew many times a
 * second. The kinks are straight between their corners; rounded, it would read as a wobbling rope.
 */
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
    const material = createEffectMaterial("rigged-lightning", AdditiveBlending);
    const across = uv().x.mul(2).sub(1).abs().oneMinus();
    const core = uv().y;
    material.colorNode = mix(mix(color(colours.halo), color(colours.body), across.pow(2)), color(colours.core), core);
    material.opacityNode = mix(across.pow(2).mul(0.6), across.pow(0.8), core).mul(this.power.node);
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 33;
    this.mesh.visible = false;
  }

  /** Arcs this frame between two points, seen from `camera`, its kinks `spread` wide. */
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
        // Both layers of a filament must follow one path, so the path is drawn from the filament's own seed.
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
      // A trunk is pinned at the hand and at the target; a branch only at the hand, and strays as it goes.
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

  /** Writes one stretch of ribbon, turned to face the camera so it keeps its width from any side. */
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
    const corners = [
      POINT_A.copy(start).sub(EDGE_A).clone(),
      POINT_B.copy(start).add(EDGE_A).clone(),
      POINT_A.copy(end).sub(EDGE_B).clone(),
      POINT_B.copy(end).add(EDGE_B).clone(),
    ];
    for (const corner of [0, 1, 2, 2, 1, 3]) {
      this.positions.setXYZ(vertex++, corners[corner].x, corners[corner].y, corners[corner].z);
    }
    return vertex;
  }
}

/** Each ribbon vertex's place across its filament, 0 to 1, and whether it belongs to the hot line. */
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

/** A repeatable stream of numbers from 0 to 1 for a seed. */
function seededRandom(seed: number): () => number {
  let state = (seed >>> 0) + 0x9e3779b9;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 0x85ebca6b);
    state = Math.imul(state ^ (state >>> 13), 0xc2b2ae35);
    state ^= state >>> 16;
    return (state >>> 0) / 0xffffffff;
  };
}

/** Light burning on the ground where an effect lands: a hot centre breaking into wandering fingers at its edge. */
export class GroundGlow {
  public readonly mesh: Mesh;
  private readonly time = uniform(0);
  private readonly power = new FedPower(0.08, 0.5);

  constructor(colours: SpellColours) {
    const geometry = new PlaneGeometry(2, 2);
    geometry.rotateX(-Math.PI / 2);
    const material = createEffectMaterial("rigged-ground-glow", AdditiveBlending);
    const centred = uv().sub(0.5).mul(2);
    const radius = centred.length();
    // Read in the plane and warped, so the fingers meander; read on the bearing, they would be straight spokes.
    const fingers = turbulence(vec3(centred.x.mul(2.6), centred.y.mul(2.6), this.time.mul(0.9)));
    const reach = smoothstep(fingers.mul(0.75).add(0.25), float(0.05), radius);
    material.colorNode = mix(color(colours.halo), color(colours.core), radius.oneMinus().pow(2.5));
    material.opacityNode = reach.mul(fingers.mul(0.7).add(0.3)).mul(this.power.node).clamp(0, 1);
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 31;
    this.mesh.visible = false;
  }

  /** Burns this frame on the ground at `position`, `radius` wide. */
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

/** The light an effect throws on the ground and the beasts round it, flickering as fire and lightning do. */
export class EffectLight {
  public readonly light: PointLight;
  private readonly power = new FedPower(0.06, 0.25);

  constructor(
    colour: string,
    private readonly intensity: number,
    private readonly flicker: number,
  ) {
    this.light = new PointLight(colour, 0, 6, 1.6);
  }

  /** Shines this frame from `position`. */
  public shine(position: Readonly<Vector3>): void {
    this.power.feed();
    this.light.position.copy(position);
  }

  public update(deltaSeconds: number): void {
    this.power.advance(deltaSeconds);
    this.light.intensity = this.intensity * this.power.value * (1 - this.flicker * Math.random());
  }

  public stop(): void {
    this.power.reset();
    this.light.intensity = 0;
  }

  public dispose(): void {
    this.light.removeFromParent();
    this.light.dispose();
  }
}

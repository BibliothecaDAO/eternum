import {
  AdditiveBlending,
  Box3,
  type Camera,
  Color,
  DoubleSide,
  LinearFilter,
  Mesh,
  NoBlending,
  type Object3D,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  RedFormat,
  RenderTarget,
  Scene,
  Vector2,
  Vector3,
} from "three";
import type Node from "three/src/nodes/core/Node.js";
import {
  cameraProjectionMatrix,
  float,
  positionGeometry,
  screenUV,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type NodeFrame, NodeUpdateType, RendererUtils, TempNode } from "three/webgpu";

import type { AspectId } from "@bibliothecadao/types";

import { TERRAIN_GROUND_HEIGHT } from "@/three/terrain/terrain-surface";

import { type Pose, setCameraToPose } from "./camera-pose";
import type { HallThing } from "./hall-stands";
import { HOME_ISLES, type HomeIsles, looksAcross } from "./home-isles";
import type { PlaceScreen } from "./place";

export type ThingName = keyof HomeIsles | "army" | HallThing | `tower-${AspectId}`;

export type SignAnchor = readonly [x: number, y: number, edge?: "above" | "left" | "right"];

export interface Things {
  put(name: ThingName, objects: readonly Object3D[], boxes?: readonly Box3[]): void;
  at(x: number, y: number, pose: Pose, screen: PlaceScreen): ThingName | null;
  signAt(name: keyof HomeIsles, pose: Pose, screen: PlaceScreen): SignAnchor | null;
  light(name: ThingName | null): void;
  point(name: ThingName | null): void;
  stood(): void;
  take(objects: ReadonlyMap<ThingName, readonly Object3D[]>): void;
  warm(draw: () => void): void;
  advance(seconds: number, pose: Pose): void;
  dispose(): void;
}

const GROUND = new Plane(new Vector3(0, 1, 0), -TERRAIN_GROUND_HEIGHT);
const LINE = { color: "#ffd873", reach: 2.2, power: 1.3 } as const;
const HALO = { color: "#ff9a2e", reach: 7, power: 0.7 } as const;
const TAPS = 12;
const IN_A_SLIT = { from: 0.76, whole: 0.84 } as const;
const AHEAD_OF_THE_THING = 0.5;
const LIGHTS_IN_SECONDS = 0.12;
const TREMBLES_MS = 400;
const WARMING_SIZE = 16;
const OVER_THE_LAND = 50;

const isSamePose = (one: Pose | null, other: Pose): boolean =>
  one !== null &&
  one.distance === other.distance &&
  one.tilt === other.tilt &&
  one.turn === other.turn &&
  one.target.every((at, axis) => at === other.target[axis]);

const isSolid = (part: Object3D): part is Mesh =>
  part instanceof Mesh && [part.material].flat().every(({ transparent }) => !transparent);

const isInSight = ({ visible, parent }: Object3D): boolean => visible && (parent === null || isInSight(parent));

const solidPartsOf = (objects: readonly Object3D[]): Mesh[] => {
  const parts: Mesh[] = [];
  for (const object of objects) object.traverseVisible((part) => void (isSolid(part) && parts.push(part)));
  return parts;
};

const boxAround = (parts: readonly Mesh[]): Box3 => {
  const box = new Box3();
  for (const part of parts) {
    part.updateWorldMatrix(true, false);
    box.expandByObject(part);
  }
  return box;
};

interface StandingThing {
  name: ThingName;
  objects: readonly Object3D[];
  boxes: readonly Box3[];
}

const thingOf = (name: ThingName, objects: readonly Object3D[], boxes?: readonly Box3[]): StandingThing => ({
  name,
  objects,
  boxes: boxes ?? [boxAround(solidPartsOf(objects))],
});

const thingsIn = (objects: ReadonlyMap<ThingName, readonly Object3D[]>): StandingThing[] =>
  [...objects].map(([name, own]) => thingOf(name, own));

const isShown = ({ objects }: StandingThing): boolean => objects.some(isInSight);

class ShapeNode extends TempNode<"vec4"> {
  readonly shape = new RenderTarget(WARMING_SIZE, WARMING_SIZE, {
    format: RedFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  });
  objects: readonly Object3D[] = [];
  isWarming = true;
  private readonly shapeScene = new Scene();
  private readonly white = new MeshBasicNodeMaterial({
    color: "#fff",
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  });
  private readonly size = new Vector2();
  private state: object | undefined;

  constructor() {
    super("vec4");
    this.updateBeforeType = NodeUpdateType.FRAME;
    this.shapeScene.matrixWorldAutoUpdate = false;
    this.shapeScene.overrideMaterial = this.white;
  }

  override setup() {
    return texture(this.shape.texture, screenUV);
  }

  override updateBefore({ renderer, camera }: NodeFrame): undefined {
    if (!renderer || !camera) return;
    renderer.getSize(this.size);
    if (!this.isWarming) this.shape.setSize(this.size.x, this.size.y);
    this.shapeScene.children = solidPartsOf(this.objects.filter(isInSight));
    this.state = RendererUtils.resetRendererState(renderer, this.state as never);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.shape);
    renderer.render(this.shapeScene, camera as Camera);
    RendererUtils.restoreRendererState(renderer, this.state as never);
  }

  override dispose(): void {
    this.shape.dispose();
    this.white.dispose();
    super.dispose();
  }
}

const outlineOf = (node: ShapeNode, pixel: Node<"vec2">, power: Node<"float">, away: Node<"float">): Mesh => {
  const shape = node as unknown as Node<"vec4">;
  const shapeAt = (at: Node<"vec2">) => texture(node.shape.texture, at).r;
  const around = (reach: number, turn: number) =>
    Array.from({ length: TAPS }, (_, tap) => {
      const angle = ((tap + turn) / TAPS) * Math.PI * 2;
      return shapeAt(screenUV.add(vec2(Math.cos(angle), Math.sin(angle)).mul(pixel).mul(reach)));
    });
  const share = (taps: ReturnType<typeof around>) =>
    taps.reduce<Node<"float">>((sum, tap) => sum.add(tap), float(0)).div(TAPS);
  const line = share(around(LINE.reach, 0)).mul(2.4).clamp(0, 1).mul(LINE.power);
  const wide = around(HALO.reach, 0.5);
  const near = around(HALO.reach / 2, 0);
  const halo = share([...wide, ...near]).mul(HALO.power);
  const outOfSlits = smoothstep(IN_A_SLIT.from, IN_A_SLIT.whole, share(wide).max(share(near))).oneMinus();
  const lineTint = vec4(new Color(LINE.color), 1).rgb.mul(line);
  const haloTint = vec4(new Color(HALO.color), 1).rgb.mul(halo);
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: false,
  });
  const before = cameraProjectionMatrix.mul(vec4(0, 0, away.negate(), 1));
  material.vertexNode = vec4(positionGeometry.xy, before.z.div(before.w), 1);
  material.colorNode = lineTint.add(haloTint).mul(shape.r.oneMinus()).mul(outOfSlits).mul(power);
  const outline = new Mesh(new PlaneGeometry(2, 2), material);
  outline.name = "thing outline";
  outline.frustumCulled = false;
  outline.renderOrder = OVER_THE_LAND;
  return outline;
};

export function standThings(
  scene: Scene,
  objects: ReadonlyMap<ThingName, readonly Object3D[]>,
  soundPoint: () => void,
  islands?: { isles: HomeIsles; isleAt(x: number, z: number): keyof HomeIsles | null },
): Things {
  let things = thingsIn(objects);
  const objectsOf = (standing: readonly StandingThing[]) => standing.flatMap((thing) => thing.objects);
  const node = new ShapeNode();
  node.objects = objectsOf(things);
  const power = uniform(0);
  const pixel = uniform(new Vector2(1, 1));
  const away = uniform(1);
  const outline = outlineOf(node, pixel, power, away);
  scene.add(outline);
  const eye = new PerspectiveCamera();
  const ray = new Raycaster();
  const spot = new Vector3();
  let lit: ThingName | null = null;
  let told: { name: ThingName; leftAt: number } | null = null;
  let isNewlyPointed = false;
  let lastPose: Pose | null = null;

  const isTrembling = (name: ThingName): boolean =>
    told?.name === name && performance.now() - told.leftAt < TREMBLES_MS;
  const light = (name: ThingName | null): void => {
    if (told && lit === told.name && name !== lit) told.leftAt = performance.now();
    lit = name;
    if (name) node.objects = objectsOf(things.filter((thing) => thing.name === name));
  };
  const soundThePointed = (cameraRests: boolean): void => {
    if (lit && isNewlyPointed && cameraRests && !isTrembling(lit)) {
      soundPoint();
      told = { name: lit, leftAt: Infinity };
    }
    isNewlyPointed = false;
  };

  const lookFrom = (pose: Pose, { width, height }: PlaceScreen): void => {
    eye.aspect = width / height;
    setCameraToPose(eye, pose);
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
  };

  const nearestOf = (name: ThingName, pose: Pose): number => {
    setCameraToPose(eye, pose);
    eye.updateMatrixWorld();
    const ahead = eye.getWorldDirection(new Vector3());
    const nearest = things
      .filter((thing) => thing.name === name)
      .flatMap(({ boxes }) => boxes)
      .map(({ min, max }) => {
        spot.set(ahead.x > 0 ? min.x : max.x, ahead.y > 0 ? min.y : max.y, ahead.z > 0 ? min.z : max.z);
        return spot.sub(eye.position).dot(ahead);
      });
    return Math.max(eye.near * 2, Math.min(...nearest, eye.far) - AHEAD_OF_THE_THING);
  };

  const put: Things["put"] = (name, objects, boxes) => {
    things = [...things.filter((thing) => thing.name !== name), thingOf(name, objects, boxes)];
    if (node.isWarming) node.objects = objectsOf(things);
    else if (lit === name) light(name);
  };

  return {
    put,
    at(x, y, pose, screen) {
      lookFrom(pose, screen);
      ray.setFromCamera(new Vector2((x / screen.width) * 2 - 1, 1 - (y / screen.height) * 2), eye);
      const reached = things
        .filter(isShown)
        .flatMap(({ name, boxes }) => boxes.map((box) => ({ name, box })))
        .flatMap(({ name, box }) =>
          ray.ray.intersectBox(box, spot) ? [{ name, away: spot.distanceTo(eye.position) }] : [],
        );
      const front = reached.toSorted((one, other) => one.away - other.away)[0];
      if (front) return front.name;
      if (!islands || !ray.ray.intersectPlane(GROUND, spot)) return null;
      const isle = islands.isleAt(spot.x, spot.z);
      return things.some((thing) => thing.name === isle && isShown(thing)) ? isle : null;
    },
    signAt(name, pose, screen) {
      const thing = things.find((each) => each.name === name && isShown(each));
      if (!thing) return null;
      lookFrom(pose, screen);
      let edge: SignAnchor[2];
      if (!islands || (name === "castle" && islands.isles === HOME_ISLES.desktop)) {
        const { min, max } = thing.boxes.reduce((sum, box) => sum.union(box), new Box3());
        spot.set((min.x + max.x) / 2, max.y, min.z);
        edge = "above";
      } else {
        const [x, z, radius] = islands.isles[name];
        if (looksAcross(islands.isles, screen)) {
          if (name === "castle") spot.set(x + radius, TERRAIN_GROUND_HEIGHT, z);
          else {
            edge = name === "shop" ? "left" : "right";
            spot.set(x, TERRAIN_GROUND_HEIGHT, z + (edge === "left" ? radius : -radius));
          }
        } else spot.set(x, TERRAIN_GROUND_HEIGHT, z + radius);
      }
      const { x, y } = spot.project(eye);
      return [((x + 1) / 2) * screen.width, ((1 - y) / 2) * screen.height, edge];
    },
    light,
    point(name) {
      if (name !== lit) isNewlyPointed = name !== null;
      light(name);
    },
    stood() {
      node.isWarming = false;
    },
    take(more) {
      things = [...things, ...thingsIn(more)];
    },
    warm(draw) {
      const { isWarming, objects } = node;
      const { visible } = outline;
      Object.assign(node, { isWarming: true, objects: objectsOf(things) });
      outline.visible = true;
      draw();
      Object.assign(node, { isWarming, objects });
      outline.visible = visible;
    },
    advance(seconds, pose) {
      soundThePointed(isSamePose(lastPose, pose));
      lastPose = pose;
      const step = seconds / LIGHTS_IN_SECONDS;
      power.value = Math.min(1, Math.max(0, power.value + (lit ? step : -step)));
      if (lit) away.value = nearestOf(lit, pose);
      outline.visible = node.isWarming || power.value > 0;
      pixel.value.set(1 / window.innerWidth, 1 / window.innerHeight);
    },
    dispose() {
      node.dispose();
    },
  };
}

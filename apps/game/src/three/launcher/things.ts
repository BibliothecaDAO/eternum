import {
  AdditiveBlending,
  Box3,
  type Camera,
  Color,
  LinearFilter,
  Mesh,
  NoBlending,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RedFormat,
  RenderTarget,
  Scene,
  Vector2,
  Vector3,
} from "three";
import type Node from "three/src/nodes/core/Node.js";
import { float, positionGeometry, screenUV, texture, uniform, vec2, vec4 } from "three/tsl";
import { MeshBasicNodeMaterial, type NodeFrame, NodeUpdateType, RendererUtils, TempNode } from "three/webgpu";

import type { AspectId } from "@bibliothecadao/types";

import { type Pose, setCameraToPose } from "./camera-pose";
import type { HallThing } from "./hall-stands";
import type { HomeIsles } from "./home-isles";
import type { PlaceScreen } from "./place";

export type ThingName = keyof HomeIsles | "army" | HallThing | `tower-${AspectId}`;

export interface Things {
  put(name: ThingName, objects: readonly Object3D[], boxes?: readonly Box3[]): void;
  at(x: number, y: number, pose: Pose, screen: PlaceScreen): ThingName | null;
  topOf(name: ThingName, pose: Pose, screen: PlaceScreen): readonly [x: number, y: number] | null;
  light(name: ThingName | null): void;
  point(name: ThingName | null): void;
  stood(): void;
  take(objects: ReadonlyMap<ThingName, readonly Object3D[]>): void;
  warm(draw: () => void): void;
  advance(seconds: number, pose: Pose): void;
  dispose(): void;
}

const LINE = { color: "#ffd873", reach: 2.2, power: 1.3 } as const;
const HALO = { color: "#ff9a2e", reach: 7, power: 0.7 } as const;
const TAPS = 12;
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
  parts: readonly Mesh[];
  boxes: readonly Box3[];
}

const thingOf = (name: ThingName, objects: readonly Object3D[], boxes?: readonly Box3[]): StandingThing => {
  const parts = solidPartsOf(objects);
  return { name, objects, parts, boxes: boxes ?? [boxAround(parts)] };
};

const thingsIn = (objects: ReadonlyMap<ThingName, readonly Object3D[]>): StandingThing[] =>
  [...objects].map(([name, own]) => thingOf(name, own));

const isInSight = ({ visible, parent }: Object3D): boolean => visible && (parent === null || isInSight(parent));
const isShown = ({ objects }: StandingThing): boolean => objects.some(isInSight);

class ShapeNode extends TempNode<"vec4"> {
  readonly shape = new RenderTarget(WARMING_SIZE, WARMING_SIZE, {
    format: RedFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  });
  parts: readonly Mesh[] = [];
  isWarming = true;
  private readonly shapeScene = new Scene();
  private readonly white = new MeshBasicNodeMaterial({
    color: "#fff",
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
    this.shapeScene.children = [...this.parts];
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

const outlineOf = (node: ShapeNode, pixel: Node<"vec2">, power: Node<"float">): Mesh => {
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
  const halo = share([...around(HALO.reach, 0), ...around(HALO.reach / 2, 0.5)]).mul(HALO.power);
  const lineTint = vec4(new Color(LINE.color), 1).rgb.mul(line);
  const haloTint = vec4(new Color(HALO.color), 1).rgb.mul(halo);
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: false,
  });
  material.vertexNode = vec4(positionGeometry.xy, 0, 1);
  material.colorNode = lineTint.add(haloTint).mul(shape.r.oneMinus()).mul(power);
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
): Things {
  let things = thingsIn(objects);
  const partsOf = (standing: readonly StandingThing[]) => standing.flatMap(({ parts }) => parts);
  const node = new ShapeNode();
  node.parts = partsOf(things);
  const power = uniform(0);
  const pixel = uniform(new Vector2(1, 1));
  const outline = outlineOf(node, pixel, power);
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
    if (name) node.parts = partsOf(things.filter((thing) => thing.name === name && isShown(thing)));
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

  const put: Things["put"] = (name, objects, boxes) => {
    things = [...things.filter((thing) => thing.name !== name), thingOf(name, objects, boxes)];
    if (node.isWarming) node.parts = partsOf(things);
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
      return reached.toSorted((one, other) => one.away - other.away)[0]?.name ?? null;
    },
    topOf(name, pose, screen) {
      const thing = things.find((each) => each.name === name && isShown(each));
      if (!thing) return null;
      lookFrom(pose, screen);
      const { min, max } = thing.boxes.reduce((sum, box) => sum.union(box), new Box3());
      const { x, y } = spot.set((min.x + max.x) / 2, max.y, min.z).project(eye);
      return [((x + 1) / 2) * screen.width, ((1 - y) / 2) * screen.height];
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
      const { isWarming, parts } = node;
      const { visible } = outline;
      Object.assign(node, { isWarming: true, parts: partsOf(things.filter(isShown)) });
      outline.visible = true;
      draw();
      Object.assign(node, { isWarming, parts });
      outline.visible = visible;
    },
    advance(seconds, pose) {
      soundThePointed(isSamePose(lastPose, pose));
      lastPose = pose;
      const step = seconds / LIGHTS_IN_SECONDS;
      power.value = Math.min(1, Math.max(0, power.value + (lit ? step : -step)));
      outline.visible = node.isWarming || power.value > 0;
      pixel.value.set(1 / window.innerWidth, 1 / window.innerHeight);
    },
    dispose() {
      node.dispose();
    },
  };
}

import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MeshBasicNodeMaterial } from "three/webgpu";

export interface WorldFxArrow {
  effectId: number;
  from: Vector3;
  to: Vector3;
  seconds: number;
}

const CAPACITY = 16;
const LENGTH = 0.46;
const SHAFT = 0.035;
const ARC = 0.16;
const WOOD = new Color("#4a2f1c");
const STEEL = new Color("#fff6dc");
const FEATHER = new Color("#fff6dc");
const FLIES_ALONG = new Vector3(0, 0, 1);
const SIZE = new Vector3(1, 1, 1);

export class WorldFxArrows {
  readonly mesh = new InstancedMesh(arrowGeometry(), arrowMaterial(), CAPACITY);
  private arrows: (WorldFxArrow & { age: number })[] = [];
  private readonly at = new Vector3();
  private readonly heading = new Vector3();
  private readonly turn = new Quaternion();
  private readonly matrix = new Matrix4();

  constructor() {
    this.mesh.name = "world-fx-arrows";
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.draw();
  }

  get activeCount(): number {
    return this.arrows.length;
  }

  loose(arrow: WorldFxArrow): void {
    this.arrows = [...this.arrows, { ...arrow, age: 0 }].slice(-CAPACITY);
  }

  update(deltaSeconds: number): void {
    if (this.arrows.length === 0) return;
    for (const arrow of this.arrows) arrow.age += deltaSeconds;
    this.arrows = this.arrows.filter(({ age, seconds }) => age < seconds);
    this.draw();
  }

  hasEffect(effectId: number): boolean {
    return this.arrows.some((arrow) => arrow.effectId === effectId);
  }

  releaseEffect(effectId: number): void {
    this.arrows = this.arrows.filter((arrow) => arrow.effectId !== effectId);
    this.draw();
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }

  private draw(): void {
    this.arrows.forEach((arrow, index) => this.mesh.setMatrixAt(index, this.placeOf(arrow)));
    this.mesh.count = this.arrows.length;
    this.mesh.visible = this.arrows.length > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private placeOf({ from, to, seconds, age }: WorldFxArrow & { age: number }): Matrix4 {
    const share = age / seconds;
    this.at.lerpVectors(from, to, share);
    this.at.y += 4 * ARC * share * (1 - share);
    this.heading.subVectors(to, from);
    this.heading.y += 4 * ARC * (1 - 2 * share);
    this.turn.setFromUnitVectors(FLIES_ALONG, this.heading.normalize());
    return this.matrix.compose(this.at, this.turn, SIZE);
  }
}

function arrowGeometry(): BufferGeometry {
  const head = new ConeGeometry(SHAFT * 1.6, LENGTH * 0.26, 4).rotateX(Math.PI / 2).translate(0, 0, -LENGTH * 0.13);
  const shaft = new BoxGeometry(SHAFT, SHAFT, LENGTH * 0.76).translate(0, 0, -LENGTH * 0.62);
  const feathers = [0, Math.PI / 2].map((turn) =>
    new BoxGeometry(SHAFT * 3.4, SHAFT * 0.5, LENGTH * 0.24).rotateZ(turn).translate(0, 0, -LENGTH * 0.9),
  );
  const parts = [painted(head, STEEL), painted(shaft, WOOD), ...feathers.map((feather) => painted(feather, FEATHER))];
  const arrow = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return arrow;
}

function painted(part: BufferGeometry, color: Color): BufferGeometry {
  const { count } = part.getAttribute("position");
  part.setAttribute(
    "color",
    new Float32BufferAttribute(Array.from({ length: count }, () => color.toArray()).flat(), 3),
  );
  return part;
}

function arrowMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ vertexColors: true });
  material.name = "world-fx-arrow";
  return material;
}

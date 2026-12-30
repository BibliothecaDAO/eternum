import { DoubleSide, Mesh, type PerspectiveCamera, ShapeGeometry, Texture, Vector2, Vector3 } from "three";
import { screenUV, texture, uniform } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

import { hexagonShape } from "./hexagon";

const HALF_WIDTH = Math.sqrt(3) / 2;
const ROOM_ROUND_IT = 1.12;
const CORNER = 8;
const INSIDE = 0.985;
const SCREEN_CORNERS = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
] as const;

const NOTHING_YET = new Texture();

const pictureSizeFor = (seen: number): number => ((seen * ROOM_ROUND_IT) ** -CORNER + 1) ** (-1 / CORNER);

export class GateWindow {
  readonly mesh: Mesh<ShapeGeometry, MeshBasicNodeMaterial>;
  private readonly middle = uniform(new Vector2(0.5, 0.5));
  private readonly size = uniform(1);
  private readonly picture;
  private sizeAtRest: number | null = null;
  private shownWhole = 0;
  private fills = false;

  constructor(private readonly reach: number) {
    this.picture = texture(NOTHING_YET, screenUV.sub(this.middle).div(this.size).add(0.5).clamp(0.001, 0.999));
    const material = new MeshBasicNodeMaterial({ fog: false, side: DoubleSide });
    material.colorNode = this.picture.rgb;
    this.mesh = new Mesh(new ShapeGeometry(hexagonShape(reach * 1.03)), material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  get share(): number {
    return this.shownWhole;
  }

  get fillsTheScreen(): boolean {
    return this.fills;
  }

  show(behind: Texture | null): void {
    this.picture.value = behind ?? NOTHING_YET;
    this.mesh.visible = behind !== null;
  }

  rest(): void {
    this.sizeAtRest = null;
  }

  look(camera: PerspectiveCamera): void {
    const { mesh, reach } = this;
    mesh.updateWorldMatrix(true, false);
    const seenAt = (x: number, y: number) => new Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld).project(camera);
    const [top, foot, side] = [seenAt(0, reach), seenAt(0, -reach), seenAt(reach * HALF_WIDTH, 0)];
    const middle = { x: (top.x + foot.x) / 2, y: (top.y + foot.y) / 2 };
    const size = pictureSizeFor(Math.max(Math.abs(top.y - foot.y) / 2, Math.abs(side.x - middle.x)));
    this.sizeAtRest ??= size;
    this.shownWhole = Math.min(1, Math.max(0, (size - this.sizeAtRest) / (1 - this.sizeAtRest)));
    const left = 1 - this.shownWhole;
    this.size.value = size;
    this.middle.value.set(0.5 + (middle.x / 2) * left, 0.5 - (middle.y / 2) * left);
    this.fills = size > INSIDE && SCREEN_CORNERS.every(([x, y]) => this.holds(camera, x, y));
  }

  private holds(camera: PerspectiveCamera, x: number, y: number): boolean {
    const way = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position);
    const middle = this.mesh.getWorldPosition(new Vector3());
    const met = camera.position
      .clone()
      .addScaledVector(way, (middle.z - camera.position.z) / way.z)
      .sub(middle);
    const [across, up] = [Math.abs(met.x), Math.abs(met.y)];
    return Math.max(across, across / 2 + up * HALF_WIDTH) < this.reach * HALF_WIDTH * INSIDE;
  }
}

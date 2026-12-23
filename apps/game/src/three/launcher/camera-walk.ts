import type { PerspectiveCamera } from "three";

import type { PlaceMove } from "./place";

export interface Pose {
  target: readonly [x: number, y: number, z: number];
  distance: number;
  tilt: number;
  turn: number;
  fov: number;
}

interface Walk {
  from: Pose;
  to: () => Pose;
  seconds: number;
  elapsed: number;
  arrive: () => void;
}

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const between = (from: number, to: number, share: number): number => from + (to - from) * share;
const eased = (share: number): number => (share < 0.5 ? 4 * share ** 3 : 1 - (-2 * share + 2) ** 3 / 2);

const poseBetween = (from: Pose, to: Pose, share: number): Pose => ({
  target: [
    between(from.target[0], to.target[0], share),
    between(from.target[1], to.target[1], share),
    between(from.target[2], to.target[2], share),
  ],
  distance: Math.exp(between(Math.log(from.distance), Math.log(to.distance), share)),
  tilt: between(from.tilt, to.tilt, share),
  turn: between(from.turn, to.turn, share),
  fov: between(from.fov, to.fov, share),
});

export function setCameraToPose(camera: PerspectiveCamera, pose: Pose): void {
  const [x, y, z] = pose.target;
  const flat = Math.sin(radians(pose.tilt)) * pose.distance;
  if (camera.fov !== pose.fov) {
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
  }
  camera.position.set(
    x + Math.sin(radians(pose.turn)) * flat,
    y + Math.cos(radians(pose.tilt)) * pose.distance,
    z + Math.cos(radians(pose.turn)) * flat,
  );
  camera.lookAt(x, y, z);
}

export class CameraWalk {
  private walk: Walk | null = null;
  private rest: () => Pose;
  private shown: Pose;

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly movesAreCut: () => boolean,
    rest: () => Pose,
  ) {
    this.rest = rest;
    this.shown = rest();
  }

  get pose(): Pose {
    return this.shown;
  }

  get rests(): boolean {
    return this.walk === null;
  }

  standAt(rest: () => Pose): void {
    this.cut();
    this.rest = rest;
    this.apply(rest());
  }

  arrive({ pose, seconds }: PlaceMove): Promise<void> {
    this.cut();
    this.apply(pose);
    return this.start(pose, this.rest, seconds);
  }

  leave({ pose, seconds }: PlaceMove): Promise<void> {
    this.cut();
    this.rest = () => pose;
    return this.start(this.shown, this.rest, seconds);
  }

  cut(): void {
    const { walk } = this;
    if (!walk) return;
    this.walk = null;
    this.apply(walk.to());
    walk.arrive();
  }

  advance(seconds: number): void {
    const { walk } = this;
    if (!walk) return this.apply(this.rest());
    walk.elapsed += seconds;
    if (walk.elapsed >= walk.seconds) return this.cut();
    this.apply(poseBetween(walk.from, walk.to(), eased(walk.elapsed / walk.seconds)));
  }

  private start(from: Pose, to: () => Pose, seconds: number): Promise<void> {
    return new Promise((arrive) => {
      this.walk = { from, to, seconds, elapsed: 0, arrive };
      if (this.movesAreCut()) this.cut();
    });
  }

  private apply(pose: Pose): void {
    this.shown = pose;
    setCameraToPose(this.camera, pose);
  }
}

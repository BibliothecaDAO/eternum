import {
  type DirectionalLight,
  Frustum,
  MathUtils,
  Matrix4,
  PerspectiveCamera,
  Quaternion,
  Sphere,
  Vector3,
} from "three";

import type { TerrainPropInstance } from "./terrain-types";

const WIDER_BY = MathUtils.degToRad(3);
const REACH = 1;
const MOVED = 1;
const TURNED = MathUtils.degToRad(2);
const LOWEST_SUN = 0.1;

const widened = (tangent: number): number => Math.tan(Math.min(Math.atan(tangent) + WIDER_BY, 1.5));

export class TerrainPropView {
  private readonly frustum = new Frustum();
  private readonly shadowPerHeight = new Vector3();
  private readonly seenFrom = new Vector3(Infinity, Infinity, Infinity);
  private readonly seenAlong = new Quaternion();
  private seenThrough = 0;
  private readonly sphere = new Sphere();
  private readonly wide = new PerspectiveCamera();

  lookFrom(camera: PerspectiveCamera, sun: DirectionalLight): boolean {
    if (this.stillCovers(camera)) return false;
    this.seenFrom.copy(camera.position);
    this.seenAlong.copy(camera.quaternion);
    this.seenThrough = lensOf(camera);
    const up = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const [tall, broad] = [widened(up), widened(up * camera.aspect)];
    this.wide.copy(camera);
    this.wide.fov = MathUtils.radToDeg(Math.atan(tall)) * 2;
    this.wide.aspect = broad / tall;
    this.wide.updateProjectionMatrix();
    this.wide.updateMatrixWorld(true);
    this.frustum.setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(this.wide.projectionMatrix, this.wide.matrixWorldInverse),
    );
    const { x, y, z } = this.shadowPerHeight.copy(sun.target.position).sub(sun.position).normalize();
    this.shadowPerHeight.set(x, 0, z).divideScalar(Math.max(LOWEST_SUN, -y));
    return true;
  }

  holds({ worldX, worldY, worldZ }: TerrainPropInstance, radius: number, casts: boolean): boolean {
    const { sphere, shadowPerHeight } = this;
    sphere.radius = radius + REACH;
    const steps = casts ? Math.ceil(shadowPerHeight.length()) : 0;
    for (let step = 0; step <= steps; step++) {
      const along = steps === 0 ? 0 : (step / steps) * radius;
      sphere.center.set(worldX, worldY, worldZ).addScaledVector(shadowPerHeight, along);
      if (this.frustum.intersectsSphere(sphere)) return true;
    }
    return false;
  }

  shows(x: number, y: number, z: number, radius: number): boolean {
    this.sphere.center.set(x, y, z);
    this.sphere.radius = radius + REACH;
    return this.frustum.intersectsSphere(this.sphere);
  }

  distanceTo({ worldX, worldY, worldZ }: TerrainPropInstance): number {
    const { x, y, z } = this.seenFrom;
    return Math.hypot(worldX - x, worldY - y, worldZ - z);
  }

  private stillCovers(camera: PerspectiveCamera): boolean {
    return (
      lensOf(camera) === this.seenThrough &&
      camera.position.distanceTo(this.seenFrom) < MOVED &&
      camera.quaternion.angleTo(this.seenAlong) < TURNED
    );
  }
}

const lensOf = ({ fov, aspect }: PerspectiveCamera): number => fov * 1000 + aspect;

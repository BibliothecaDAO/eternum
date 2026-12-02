import { Color, type Scene, Vector3 } from "three";
import type Node from "three/src/nodes/core/Node.js";
import {
  cameraPosition,
  dot,
  fog,
  max,
  mix,
  mx_fractal_noise_float,
  normalWorldGeometry,
  normalize,
  positionWorld,
  pow,
  rangeFogFactor,
  smoothstep,
  uniform,
  vec3,
} from "three/tsl";

import { HAZE_PAST_FOCUS } from "./lab-haze";

const HORIZON_LIFT = 1.35;
const ZENITH = new Color(0.1, 0.3, 0.72);
const CLOUD_TINT = vec3(1, 0.97, 0.93);
const tint = new Color();

export class LabSky {
  private readonly horizon = uniform(new Vector3());
  private readonly zenith = uniform(new Vector3());
  private readonly sun = uniform(new Vector3());
  private readonly sunDirection = uniform(new Vector3(0, 1, 0));
  private readonly hazeFrom = uniform(0);
  private readonly hazeTo = uniform(1);
  private readonly seconds = uniform(0);

  constructor(scene: Scene) {
    scene.backgroundNode = this.skyAlong(normalize(normalWorldGeometry));
    scene.fogNode = fog(
      this.horizonAlong(normalize(positionWorld.sub(cameraPosition))),
      rangeFogFactor(this.hazeFrom, this.hazeTo),
    );
  }

  update(sky: Color, sun: Color, sunDirection: Vector3, focus: number, delta: number): void {
    this.horizon.value.setFromColor(tint.copy(sky).multiplyScalar(HORIZON_LIFT));
    this.zenith.value.setFromColor(tint.copy(sky).multiply(ZENITH));
    this.sun.value.setFromColor(sun);
    this.sunDirection.value.copy(sunDirection);
    this.hazeFrom.value = focus + HAZE_PAST_FOCUS.from;
    this.hazeTo.value = focus + HAZE_PAST_FOCUS.to;
    this.seconds.value += delta;
  }

  private horizonAlong(ray: Node<"vec3">): Node<"vec3"> {
    return this.horizon.add(this.sun.mul(pow(this.towardSun(ray), 6).mul(0.25)));
  }

  private skyAlong(ray: Node<"vec3">): Node<"vec3"> {
    const glare = this.sun.mul(pow(this.towardSun(ray), 64).mul(0.6));
    const clear = mix(this.horizonAlong(ray), this.zenith, smoothstep(0, 0.45, ray.y)).add(glare);
    const drift = ray.xz.div(max(ray.y, 0.06)).mul(0.55).add(this.seconds.mul(0.012));
    const cloud = smoothstep(0.02, 0.55, mx_fractal_noise_float(vec3(drift, this.seconds.mul(0.01)), 4));
    const lit = CLOUD_TINT.mul(this.horizon.add(this.sun.mul(0.35)));
    return mix(clear, lit, cloud.mul(smoothstep(0.03, 0.2, ray.y)).mul(0.75));
  }

  private towardSun(ray: Node<"vec3">): Node<"float"> {
    return max(dot(ray, this.sunDirection), 0);
  }
}

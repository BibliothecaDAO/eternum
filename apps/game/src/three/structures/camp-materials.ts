import { Color } from "three";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import {
  attribute,
  clamp,
  cos,
  float,
  hash,
  instanceIndex,
  mix,
  mx_noise_float,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  uniform,
  varying,
  vec3,
} from "three/tsl";
import { mapAnimationTime } from "../effects/endgame/state";

const CAMP_GLOW_KEY = "eternum-camp-glow-v1";
const TAU = 6.2831853;

class CampGlowNodeMaterial extends MeshStandardNodeMaterial {
  constructor() {
    super();
    this.name = "Camp freed hearth glow";
    this.vertexColors = true;
    this.roughness = 0.28;
    this.metalness = 0.08;
    this.flatShading = false;

    const strength = uniform(1.85);
    const flickerSpeed = uniform(5.4);
    const flickerDepth = uniform(0.22);
    const sparkLift = uniform(0.42);
    const hotTint = uniform(new Color("#ffe89e"));

    const motion = attribute<"vec2">("campMotion", "vec2");
    const kind = motion.x;
    const seed = motion.y;
    const instPhase = hash(instanceIndex).mul(TAU);
    const clock = mapAnimationTime.mul(flickerSpeed).add(instPhase).add(seed.mul(TAU));

    const isFlame = smoothstep(0.5, 0.9, kind).mul(smoothstep(1.5, 1.1, kind));
    const isSpark = smoothstep(1.5, 1.9, kind);

    const flameRise = clamp(positionLocal.y.mul(5.0), float(0), float(1));
    const flameCurlX = sin(clock.mul(1.15).add(positionLocal.y.mul(14.0)))
      .mul(0.018)
      .mul(flameRise);
    const flameCurlZ = cos(clock.mul(0.95).sub(positionLocal.y.mul(11.0)))
      .mul(0.014)
      .mul(flameRise);
    const flameStretch = sin(clock.mul(1.4)).mul(0.022).add(0.01).mul(flameRise);
    const flameOffset = vec3(flameCurlX, flameStretch, flameCurlZ).mul(isFlame);

    const sparkAge = mapAnimationTime.mul(0.38).add(seed).add(hash(instanceIndex).mul(0.73)).fract();
    const sparkOrbit = sparkAge.mul(TAU).add(seed.mul(11.0));
    const sparkFade = sin(sparkAge.mul(Math.PI));
    const sparkOffset = vec3(
      cos(sparkOrbit).mul(0.055).mul(sparkFade),
      sparkAge.mul(sparkLift),
      sin(sparkOrbit).mul(0.055).mul(sparkFade),
    ).mul(isSpark);

    this.positionNode = positionLocal.add(flameOffset).add(sparkOffset);

    const vKind = varying(kind, "vCampGlowKind");
    const vSeed = varying(seed, "vCampGlowSeed");
    const vColor = varying(attribute<"vec3">("color", "vec3"), "vCampGlowColor");
    const vPhase = varying(instPhase, "vCampGlowPhase");

    const fragClock = mapAnimationTime.mul(flickerSpeed).add(vPhase).add(vSeed.mul(TAU));
    const noisePulse = mx_noise_float(positionWorld.mul(5.2).sub(vec3(0, mapAnimationTime.mul(2.4), 0)))
      .mul(0.5)
      .add(0.5);
    const fastWave = sin(fragClock)
      .mul(0.55)
      .add(sin(fragClock.mul(1.93)).mul(0.45));
    const flamePulse = float(1).add(fastWave.mul(flickerDepth)).add(noisePulse.sub(0.5).mul(0.28));
    const lanternPulse = float(1).add(sin(mapAnimationTime.mul(2.1).add(vPhase).add(vSeed.mul(TAU))).mul(0.08));
    const fragIsDynamic = smoothstep(0.4, 0.9, vKind);
    const pulse = mix(lanternPulse, flamePulse, fragIsDynamic);

    const fragIsSpark = smoothstep(1.5, 1.9, vKind);
    const fragSparkAge = mapAnimationTime.mul(0.38).add(vSeed).add(vPhase.div(TAU).mul(0.73)).fract();
    const sparkMask = mix(float(1), sin(fragSparkAge.mul(Math.PI)).pow(1.4), fragIsSpark);

    const heated = mix(vColor, hotTint, noisePulse.mul(0.45).mul(fragIsDynamic));
    this.emissiveNode = heated.mul(strength).mul(pulse).mul(sparkMask);
  }

  override customProgramCacheKey(): string {
    return CAMP_GLOW_KEY;
  }
}

export function createCampGlowMaterial(): MeshStandardNodeMaterial {
  return new CampGlowNodeMaterial();
}

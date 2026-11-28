import { Color, DoubleSide, Vector2 } from "three";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import {
  attribute,
  clamp,
  color,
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
  uv,
  varying,
  vec3,
} from "three/tsl";
import { applyEndgameFrost } from "../effects/endgame/field";
import { mapAnimationTime } from "../effects/endgame/state";
import { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";
import type { WeatherState } from "../managers/weather-manager";

export type CampStyle = "occupied" | "freed";

const CAMP_GLOW_KEY = "eternum-camp-glow-v1";
const CAMP_WAR_PENNANT_KEY = "eternum-camp-war-pennant-v1";
const CAMP_SMOKE_KEY = "eternum-camp-smoke-v1";
const TAU = 6.2831853;
const SMOKE_WIND_SCALE = 0.14;

const campWind = uniform(new Vector2(0.4, -0.25));

export function setCampWind(wind?: Pick<WeatherState, "windX" | "windZ">): void {
  if (!wind) return;
  campWind.value.set(wind.windX, wind.windZ);
}

function createCampPennantWaveNode(style: CampStyle) {
  const speed = uniform(style === "occupied" ? 4.4 : 2.7);
  const amp = uniform(style === "occupied" ? 0.048 : 0.032);
  const rippleAmp = uniform(style === "occupied" ? 0.022 : 0.011);

  const waveWeight = attribute<"float">("campWave", "float");
  const phase = mapAnimationTime.mul(speed).add(hash(instanceIndex).mul(TAU));
  const primary = sin(phase.sub(waveWeight.mul(5.8)).add(positionLocal.y.mul(8.5)));
  const secondary = sin(phase.mul(1.85).sub(waveWeight.mul(10.5)));
  const swayZ = primary.mul(amp).add(secondary.mul(rippleAmp)).mul(waveWeight);
  const flutterY = cos(phase.mul(1.3).sub(waveWeight.mul(6.4)))
    .mul(amp.mul(0.28))
    .mul(waveWeight);
  const tugX = primary.abs().mul(amp.mul(0.18)).mul(waveWeight).negate();

  return positionLocal.add(vec3(tugX, flutterY, swayZ));
}

class CampGlowNodeMaterial extends FrostedStandardNodeMaterial {
  private readonly campStyle: CampStyle;

  constructor(style: CampStyle) {
    super();
    this.campStyle = style;
    this.name = style === "occupied" ? "Camp occupied fire glow" : "Camp freed hearth glow";
    this.vertexColors = true;
    this.roughness = 0.28;
    this.metalness = 0.08;
    this.flatShading = false;

    const strength = uniform(style === "occupied" ? 2.15 : 1.85);
    const flickerSpeed = uniform(style === "occupied" ? 7.6 : 5.4);
    const flickerDepth = uniform(style === "occupied" ? 0.34 : 0.22);
    const sparkLift = uniform(style === "occupied" ? 0.34 : 0.42);
    const hotTint = uniform(new Color(style === "occupied" ? "#ff9838" : "#ffe89e"));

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
    this.emissiveNode = applyEndgameFrost(heated.mul(strength).mul(pulse).mul(sparkMask));
  }

  override customProgramCacheKey(): string {
    return `${CAMP_GLOW_KEY}:${this.campStyle}`;
  }
}

class CampWarPennantNodeMaterial extends FrostedStandardNodeMaterial {
  constructor() {
    super();
    this.name = "Camp occupied war pennant";
    this.vertexColors = true;
    this.color.set("#ffffff");
    this.roughness = 0.92;
    this.metalness = 0;
    this.side = DoubleSide;
    this.positionNode = createCampPennantWaveNode("occupied");
  }

  override customProgramCacheKey(): string {
    return CAMP_WAR_PENNANT_KEY;
  }
}

class CampSmokeNodeMaterial extends MeshStandardNodeMaterial {
  constructor() {
    super({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      roughness: 1,
      metalness: 0,
    });
    this.name = "Camp dark smoke plume";

    const riseSpeed = uniform(0.24);
    const baseOpacity = uniform(0.54);

    const smokeAttr = attribute<"vec2">("campSmoke", "vec2");
    const seed = smokeAttr.x;
    const maxRise = smokeAttr.y;
    const instPhase = hash(instanceIndex).mul(0.71);
    const age = mapAnimationTime.mul(riseSpeed).add(seed).add(instPhase).fract();

    const swirlAngle = age.mul(TAU).add(seed.mul(9.0));
    const swirl = age.mul(0.065);
    this.positionNode = positionLocal.add(
      vec3(
        campWind.x.mul(age).mul(SMOKE_WIND_SCALE).add(cos(swirlAngle).mul(swirl)),
        age.mul(maxRise),
        campWind.y.mul(age).mul(SMOKE_WIND_SCALE).add(sin(swirlAngle).mul(swirl)),
      ),
    );

    const vAge = varying(age, "vCampSmokeAge");
    const vSeed = varying(seed, "vCampSmokeSeed");
    const radial = uv().sub(0.5).length().mul(2.0).oneMinus().clamp(0, 1).pow(1.8);
    const puffNoise = mx_noise_float(
      positionWorld.mul(4.6).add(vec3(vSeed.mul(5.0), mapAnimationTime.mul(-0.65), vSeed.mul(3.0))),
    )
      .mul(0.5)
      .add(0.5);
    const lifeFade = sin(vAge.mul(Math.PI)).pow(0.85);
    const darkSoot = color(new Color("#1d1a19"));
    const ashGrey = color(new Color("#4a433f"));

    this.colorNode = mix(darkSoot, ashGrey, puffNoise.mul(0.55).add(vAge.mul(0.35)));
    this.emissiveNode = vec3(0, 0, 0);
    this.opacityNode = radial.mul(lifeFade).mul(puffNoise.mul(0.55).add(0.45)).mul(baseOpacity);
  }

  override customProgramCacheKey(): string {
    return CAMP_SMOKE_KEY;
  }
}

export function createCampGlowMaterial(style: CampStyle): FrostedStandardNodeMaterial {
  return new CampGlowNodeMaterial(style);
}

export function createCampWarPennantMaterial(): FrostedStandardNodeMaterial {
  return new CampWarPennantNodeMaterial();
}

export function createFreedCampPennantMaterial(): FrostedStandardNodeMaterial {
  const material = new FrostedStandardNodeMaterial({
    roughness: 0.84,
    metalness: 0,
    side: DoubleSide,
  });
  material.positionNode = createCampPennantWaveNode("freed");
  return material;
}

export function createCampSmokeMaterial(): MeshStandardNodeMaterial {
  return new CampSmokeNodeMaterial();
}

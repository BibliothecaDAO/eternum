import type Node from "three/src/nodes/core/Node.js";
import type { LayerPlace } from "@bibliothecadao/types";
import { Color, Vector3 } from "three";
import {
  Fn,
  If,
  cameraPosition,
  float,
  fwidth,
  hash,
  mix,
  positionWorld,
  smoothstep,
  step,
  texture,
  uniform,
  vec2,
  vec3,
} from "three/tsl";
import { settledGraphics } from "../render-profile";
import { groundNoiseWithLean } from "./ground-noise";
import { cloudFolds, shadeFolds } from "../thick-cloud";
import { BANE_HEX, MIST_HEX } from "@/tokens";
import { mistAnimationTime } from "../effects/endgame/state";

import { TERRAIN_HEX_HORIZONTAL_SPACING } from "./terrain-coordinates";
import { terrainDetailTile } from "./terrain-detail-tile";
import { hexReach } from "./terrain-ground-node";
import { nearestHexLocalPosition } from "./terrain-hex-node";

export type MistPlace = "surface" | LayerPlace;

interface MistLook {
  density: number;
  farStart: number;
  drift: number;
  scale: number;
  flash: number;
}

const MIST_LOOKS = {
  surface: {
    density: 0,
    farStart: 40,
    drift: 1,
    scale: 1,
    flash: 0,
  },
  veil: {
    density: 0.25,
    farStart: 13,
    drift: 0.55,
    scale: 0.7,
    flash: 0.15,
  },
  hollow: {
    density: 0.3,
    farStart: 10,
    drift: 0.45,
    scale: 0.65,
    flash: 0.2,
  },
  deep: {
    density: 0.35,
    farStart: 9,
    drift: 0.4,
    scale: 0.6,
    flash: 0.2,
  },
} as const satisfies Record<MistPlace, MistLook>;

const MIST_MOTION = uniform(1);

const emptyMist = () => ({
  deep: uniform(new Color()),
  top: uniform(new Color()),
  light: uniform(new Color()),
  rim: uniform(new Color()),
  density: uniform(0),
  farStart: uniform(0),
  drift: uniform(0),
  scale: uniform(0),
  flash: uniform(0),
});

type MistUniforms = ReturnType<typeof emptyMist>;

function createMistUniforms(place: MistPlace): MistUniforms {
  const mist = emptyMist();
  writeMistLook(mist, MIST_LOOKS[place]);
  return mist;
}

function writeMistLook(mist: MistUniforms, look: MistLook): void {
  mist.deep.value.copy(mistColourOf(MIST_HEX.deep));
  mist.top.value.copy(mistColourOf(MIST_HEX.top));
  mist.light.value.copy(mistColourOf(MIST_HEX.light));
  mist.rim.value.copy(mistColourOf(MIST_HEX.rim));
  mist.density.value = look.density;
  mist.farStart.value = look.farStart;
  mist.drift.value = look.drift;
  mist.scale.value = look.scale;
  mist.flash.value = look.flash;
}

export const mistColourOf = (hex: string): Color => new Color(hex);

const PLACE_MIST = createMistUniforms("surface");
export const DEEP_MIST = createMistUniforms("deep");

const BANED_MIST = { deep: mistColourOf("#2a0c14"), top: mistColourOf("#6a2232"), light: mistColourOf(BANE_HEX) };
let shownPlace: MistPlace = "surface";
let shownBane = 0;

export function showMistOf(place: MistPlace): void {
  shownPlace = place;
  writeShownMist();
}

export function setMistBane(weight: number): void {
  if (weight === shownBane) return;
  shownBane = weight;
  writeShownMist();
}

function writeShownMist(): void {
  writeBanedMist(PLACE_MIST, MIST_LOOKS[shownPlace]);
  writeBanedMist(DEEP_MIST, MIST_LOOKS.deep);
}

function writeBanedMist(mist: MistUniforms, look: MistLook): void {
  writeMistLook(mist, look);
  mist.deep.value.lerp(BANED_MIST.deep, shownBane);
  mist.top.value.lerp(BANED_MIST.top, shownBane);
  mist.light.value.lerp(BANED_MIST.light, shownBane);
}

export function setMistMotion(strength: number): void {
  MIST_MOTION.value = strength;
}

export const MIST_FOCUS = uniform(new Vector3());
const MIST_FAR_SPAN = 12;
const MIST_FLASH_SECONDS = 11;

const mistTime = (mist: MistUniforms) => mistAnimationTime.mul(MIST_MOTION).mul(mist.drift);

const band = (reach: Node<"float">, at: number, width: Node<"float">) =>
  smoothstep(width, float(0), reach.sub(at).abs());

export function mistTileLine(): Node<"float"> {
  const reach = hexReach(nearestHexLocalPosition(positionWorld.xz)).div(TERRAIN_HEX_HORIZONTAL_SPACING / 2);
  return band(reach, 1, fwidth(reach).mul(1.6).max(0.02));
}

function grain(point: Node<"vec2">) {
  return texture(terrainDetailTile(), point.mul(0.125)).level(float(0)).g;
}

function mistFringe(at: Node<"vec2">) {
  const flow = mistTime(PLACE_MIST);
  const twist = grain(at.mul(0.85).add(vec2(flow.mul(0.17), flow.mul(-0.2))));
  return grain(at.mul(1.7).add(twist.mul(1.8)).add(flow.mul(0.12)));
}

function cloud(p: Node<"vec2">, seconds: Node<"float">) {
  const curl = grain(p.add(vec2(seconds.mul(0.08), seconds.mul(-0.1))));
  const field = p.add(curl.mul(1.3));
  const folds = cloudFolds(field, seconds, grain, [0.14, 0.11]);
  const billow = p.add(folds.mul(1.25)).toVar();
  return { folds, thick: grain(billow).toVar(), behind: grain(billow.add(vec2(-0.12, 0.19))) };
}
const BANKS = {
  body: [0.28, 0.72],
  catch: [4.5, 0.4],
  warmth: [0.54, 0.82],
  fold: [0.36, 0.66, 0.64],
};
function paintedBank(at: Node<"vec2">, tileLine: Node<"float">, mist: MistUniforms) {
  const seconds = mistTime(mist);
  const drift = vec2(seconds.mul(0.08), seconds.mul(-0.1));
  const { height, lean } = groundNoiseWithLean(at.mul(mist.scale.mul(0.2).add(0.24)).add(drift));
  const mass = smoothstep(-0.45, 0.48, height);
  const crest = lean.dot(vec2(-0.18, 0.3)).add(0.4).clamp(0, 1);
  const light = crest.mul(crest).mul(mass);
  const bank = mist.deep.mul(0.2).add(mist.top.mul(mass.mul(0.34).add(tileLine.mul(0.035))));
  const colour = bank.add(mist.light.mul(light.mul(0.13)));
  return { colour, curl: height.mul(0.32).add(0.5) };
}

export function mistBankAt(at: Node<"vec2">, cover: Node<"float">, tileLine: Node<"float">) {
  if (settledGraphics()?.profile.paintedNoise) return paintedBank(at, tileLine, PLACE_MIST);
  return { colour: mistColour(cover, tileLine), curl: mistFringe(at) };
}

export function mistColour(
  covered: Node<"float">,
  tileLine: Node<"float">,
  mist: MistUniforms = PLACE_MIST,
): Node<"vec3"> {
  return Fn(() => {
    const result = vec3(0).toVar();
    If(covered.greaterThan(0.01), () => {
      if (settledGraphics()?.profile.paintedNoise) {
        result.assign(paintedBank(positionWorld.xz, tileLine, mist).colour);
        return;
      }
      const ray = positionWorld.sub(cameraPosition).normalize();
      const p = positionWorld.xz
        .sub(ray.xz.div(ray.y.negate().max(0.1)))
        .mul(mist.scale.mul(0.1).add(0.16))
        .add(vec2(3.1, 2))
        .toVar();
      const seconds = mistTime(mist).mul(0.85);
      const bankCloud = cloud(p, seconds);
      const { folds, thick } = bankCloud;
      const { folded: shade, mass: body } = shadeFolds(bankCloud, { raised: 0.78, warmth: 0.24 }, BANKS);
      const lip = smoothstep(0.1, 0.48, covered).mul(smoothstep(1, 0.55, covered));
      const crest = smoothstep(0.45, 0.78, folds.y).mul(body);
      const violet = shade.mul(shade).mul(0.56);
      const bank = mist.deep.mul(0.4).add(mist.top.mul(body.mul(0.65)));
      const scattering = mix(violet, bank, 0.46);
      const tint = mist.light.mul(crest.mul(0.1).add(body.mul(0.022)));
      const foam = mist.rim.mul(lip.mul(thick).mul(0.12));
      result.assign(scattering.add(tint).add(foam).add(mist.top.mul(tileLine).mul(0.035)));
    });
    return result;
  })();
}
export function mistOpening(at: Node<"vec2">, cloud: Node<"float">) {
  const radius = nearestHexLocalPosition(at).length();
  const torn = radius.add(cloud.sub(0.5).mul(0.18));
  return smoothstep(0.9, 0.64, torn).mul(smoothstep(0.88, 0.8, radius));
}

export function rollingMist(at: Node<"vec2">) {
  const time = mistAnimationTime.mul(MIST_MOTION);
  const billow = grain(at.mul(0.35).add(vec2(time.mul(0.14), time.mul(-0.06)))).toVar();
  if (settledGraphics()?.profile.paintedNoise) return smoothstep(0.3, 0.7, billow);
  const under = grain(
    at
      .mul(0.66)
      .add(billow.mul(0.85))
      .sub(vec2(time.mul(0.08), time.mul(0.14))),
  );
  return smoothstep(0.32, 0.68, billow.mul(0.48).add(under.mul(0.52)));
}

export function shadowInMist(at: Node<"vec2">, steps: Node<"float">, bank: Node<"vec3">, curl: Node<"float">) {
  const time = mistAnimationTime.mul(MIST_MOTION);
  const low = settledGraphics()?.profile.paintedNoise;
  const mist = low ? curl.toVar() : grain(at.mul(0.55).add(time.mul(0.09))).toVar();
  const folds = bank.dot(vec3(0.25, 0.6, 0.15)).mul(0.09);
  const curtain = (low ? smoothstep(0.33, 0.67, mist) : rollingMist(at)).toVar();
  const smoke = folds
    .add(mist.mul(mist).mul(0.02))
    .add(curtain.mul(curtain).mul(0.024))
    .mul(smoothstep(0, 2.4, steps).mul(0.62).add(0.38));
  const darkness = smoke.add(0.0004).toVar();
  const spacing = vec2(TERRAIN_HEX_HORIZONTAL_SPACING * 9, 12);
  const cell = at.add(vec2(0, 1)).div(spacing).round().toVar();
  const stagger = cell.y.add(2).mod(3).mul(TERRAIN_HEX_HORIZONTAL_SPACING);
  const local = at.add(vec2(stagger.negate(), 1)).sub(cell.mul(spacing)).toVar();
  If(local.dot(local).lessThan(0.85), () => {
    const iron = buriedJaw(local);
    const exposed = smoothstep(0.32, 0.65, mist).mul(0.7).add(0.3);
    darkness.addAssign(iron.mul(exposed).mul(0.082));
  });
  return { shade: vec3(darkness), cloud: curtain };
}

function buriedJaw(local: Node<"vec2">) {
  const x = local.x.add(local.y.mul(0.36));
  const y = local.y.sub(local.x.mul(0.36));
  const arc = y.sub(0.27).add(x.mul(x).mul(1.05)).negate();
  const lip = smoothstep(0.066, 0.025, arc.abs());
  const tooth = x.mul(5).fract().sub(0.5).abs();
  const tips = smoothstep(0.015, -0.015, tooth.mul(0.53).add(arc).sub(0.18)).mul(smoothstep(-0.01, 0.03, arc));
  const ends = smoothstep(0.65, 0.48, x.abs());
  const face = lip.mul(0.56).add(tips.mul(0.8)).mul(ends);
  const link = y.add(0.16).add(x.mul(0.1));
  const loop = vec2(x.mul(4.5).fract().sub(0.5).mul(0.22), link.mul(1.65)).length();
  const chain = smoothstep(0.038, 0.012, loop.sub(0.09).abs())
    .mul(smoothstep(0.41, 0.58, x))
    .mul(smoothstep(0.9, 0.56, x));
  return face.add(chain.mul(0.65));
}

export function layerFloorAir(at: Node<"vec2">, mist: MistUniforms = PLACE_MIST) {
  const flowing = mistAnimationTime.mul(mist.drift);
  const slow = softMist(at.mul(mist.scale.mul(0.18)).add(vec2(flowing.mul(0.05), flowing.mul(0.02))));
  const drifting = softMist(
    at
      .mul(mist.scale.mul(0.33))
      .add(vec2(flowing.mul(-0.03), flowing.mul(0.04)))
      .add(vec2(5.1, 2.7)),
  );
  const sheets = smoothstep(0.35, 0.9, slow.mul(0.6).add(drifting.mul(0.4))).mul(mist.density);
  const from = at.sub(MIST_FOCUS.xz);
  const away = from.y.negate().max(0).mul(1.25).add(from.y.max(0).mul(0.55));
  const haze = smoothstep(mist.farStart, mist.farStart.add(MIST_FAR_SPAN), vec2(from.x.mul(0.8), away).length());
  return { colour: mist.top, sheets, haze, flash: mist.light.mul(mistFlash(at).mul(mist.flash)) };
}

function softMist(at: Node<"vec2">): Node<"float"> {
  const a = at.x.add(at.y.mul(0.6).sin().mul(1.4)).sin();
  const b = at.y.mul(1.3).add(at.x.mul(0.8).cos().mul(1.1)).sin();
  return a.mul(b).mul(0.5).add(0.5);
}

function mistFlash(at: Node<"vec2">): Node<"float"> {
  const time = mistAnimationTime;
  const cycle = time.div(MIST_FLASH_SECONDS).floor();
  const phase = time.sub(cycle.mul(MIST_FLASH_SECONDS));
  const lot = (salt: number) => hash(cycle.add(salt));
  const rise = smoothstep(0, 0.7, phase).mul(float(1).sub(smoothstep(0.7, 2.4, phase)));
  const centre = MIST_FOCUS.xz.add(vec2(lot(0).sub(0.5), lot(7.3).sub(0.5)).mul(24));
  return rise.mul(step(0.45, lot(3.1))).mul(smoothstep(14, 0, at.sub(centre).length()));
}

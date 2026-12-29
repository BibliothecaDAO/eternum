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

const LOW_LAYER = 0.45;
const HIGH_LAYER = 1.1;
const LIGHT_FROM = vec2(-0.6, 0.8);

export function mistColour(
  covered: Node<"float">,
  tileLine: Node<"float">,
  mist: MistUniforms = PLACE_MIST,
): Node<"vec3"> {
  return Fn(() => {
    const colour = vec3(0).toVar();
    const ground = positionWorld.xz;
    If(covered.greaterThan(0.01), () => {
      const time = mistTime(mist);
      const ray = positionWorld.sub(cameraPosition).normalize();
      const seenAt = (height: number) => ground.sub(ray.xz.mul(float(height).div(ray.y.negate().max(0.05))));
      const low = seenAt(LOW_LAYER);
      const high = seenAt(HIGH_LAYER);
      const deep = smoothstep(0.9, 0.985, covered);
      const cloud = (at: Node<"vec2">, size: number, drift: Node<"vec2">) =>
        texture(terrainDetailTile(), at.mul(mist.scale.mul(size)).add(drift)).level(float(0)).g;
      const lowDrift = vec2(time.mul(0.015), time.mul(-0.01));
      const billowLow = cloud(low, 0.05, lowDrift);
      const towardLight = cloud(low.add(LIGHT_FROM.mul(1.6)), 0.05, lowDrift);
      const billowHigh = cloud(high, 0.14, vec2(time.mul(-0.02), time.mul(0.009)));
      const vein = cloud(low.yx, 0.03, vec2(time.mul(-0.006), time.mul(0.005)));
      const lit = smoothstep(-0.12, 0.12, billowLow.sub(towardLight));
      const rise = smoothstep(0.3, 0.9, billowLow).mul(deep.oneMinus().mul(0.4).add(0.35));
      const lowBody = mix(mist.deep, mist.top, rise).mul(lit.mul(0.6).add(0.7));
      const highVeil = smoothstep(0.5, 0.9, billowHigh).mul(0.25);
      const body = mix(lowBody, mist.top.mul(1.15), highVeil);
      const breathe = time.mul(0.5).add(vein.mul(14)).sin().mul(0.3).add(0.7);
      const inner = mist.light
        .mul(smoothstep(0.45, 0.95, vein).pow(2))
        .mul(deep.mul(0.65).add(0.35))
        .mul(breathe)
        .mul(0.6);
      const edge = smoothstep(0.08, 0.45, covered).mul(smoothstep(0.85, 0.5, covered));
      colour.assign(body.add(inner).add(mist.rim.mul(edge).mul(0.45)).add(mist.top.mul(tileLine).mul(0.5)));
    });
    return colour;
  })();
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
function paintedBank(at: Node<"vec2">, tileLine: Node<"float">) {
  const mist = PLACE_MIST;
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

export function shoreBank(at: Node<"vec2">, cover: Node<"float">) {
  if (settledGraphics()?.profile.paintedNoise) return paintedBank(at, float(0));
  return { colour: driftingBanks(cover, float(0)), curl: mistFringe(at) };
}

export function driftingBanks(covered: Node<"float">, tileLine: Node<"float">): Node<"vec3"> {
  const mist = PLACE_MIST;
  return Fn(() => {
    const result = vec3(0).toVar();
    If(covered.greaterThan(0.01), () => {
      if (settledGraphics()?.profile.paintedNoise) {
        result.assign(paintedBank(positionWorld.xz, tileLine).colour);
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

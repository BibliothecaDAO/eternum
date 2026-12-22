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
import brandPalette from "@/brand/palette.json";
import { BANE_HEX } from "@/tokens";
import { mistAnimationTime } from "../effects/endgame/state";

import { TERRAIN_HEX_HORIZONTAL_SPACING } from "./terrain-coordinates";
import { terrainDetailTile } from "./terrain-detail-tile";
import { hexReach } from "./terrain-ground-node";
import { nearestHexLocalPosition } from "./terrain-hex-node";
import DEEP_PALETTE from "./deep-palette.json";

export type MistPlace = "surface" | LayerPlace;

interface MistLook {
  deep: string;
  top: string;
  light: string;
  rim: string;
  density: number;
  farStart: number;
  drift: number;
  scale: number;
  flash: number;
}

const BRAND_MIST = brandPalette.games.frontier.materials[1];

export const MIST_LOOKS = {
  surface: {
    deep: "#222232",
    top: "#554b72",
    light: "#c47cff",
    rim: BRAND_MIST.light.hex,
    density: 0,
    farStart: 40,
    drift: 1,
    scale: 1,
    flash: 0,
  },
  veil: {
    deep: "#322216",
    top: "#6c5138",
    light: "#ffc25d",
    rim: "#ffdbad",
    density: 0.25,
    farStart: 13,
    drift: 0.55,
    scale: 0.7,
    flash: 0.15,
  },
  hollow: {
    deep: "#0d1c35",
    top: "#384f69",
    light: "#8bf8f6",
    rim: "#c5d4ff",
    density: 0.3,
    farStart: 10,
    drift: 0.45,
    scale: 0.65,
    flash: 0.2,
  },
  deep: {
    deep: "#1c162e",
    top: "#403556",
    light: "#d15388",
    rim: DEEP_PALETTE.ivory,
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
  mist.deep.value.copy(mistColourOf(look.deep));
  mist.top.value.copy(mistColourOf(look.top));
  mist.light.value.copy(mistColourOf(look.light));
  mist.rim.value.copy(mistColourOf(look.rim));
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
const LOW_LAYER = 0.45;
const HIGH_LAYER = 1.1;
const MIST_FAR_SPAN = 12;
const MIST_FLASH_SECONDS = 11;
const LIGHT_FROM = vec2(-0.6, 0.8);

const mistTime = (mist: MistUniforms) => mistAnimationTime.mul(MIST_MOTION).mul(mist.drift);

const band = (reach: Node<"float">, at: number, width: Node<"float">) =>
  smoothstep(width, float(0), reach.sub(at).abs());

export function mistTileLine(): Node<"float"> {
  const reach = hexReach(nearestHexLocalPosition(positionWorld.xz)).div(TERRAIN_HEX_HORIZONTAL_SPACING / 2);
  return band(reach, 1, fwidth(reach).mul(1.6).max(0.02));
}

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

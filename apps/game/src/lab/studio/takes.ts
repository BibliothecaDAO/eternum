import { aspects } from "@bibliothecadao/types";

import { BASE_REALM_KIT_LEVELS } from "@/three/structures/base-realm-kit";
import { DAY_PHASE_PROGRESS } from "@/utils/cycle-progress";

import type { StudioKey, StudioPath } from "./camera-path";
import { STUDIO_PLACES, type StudioPlace } from "./fixture";
import type { StudioBattleResult, StudioSubject } from "./stage";

export const STUDIO_LIGHTS = {
  night: 0,
  morning: DAY_PHASE_PROGRESS.morning,
  noon: DAY_PHASE_PROGRESS.afternoon,
  afternoon: DAY_PHASE_PROGRESS.lateAfternoon,
  dusk: DAY_PHASE_PROGRESS.dusk,
} as const;
export type StudioLight = keyof typeof STUDIO_LIGHTS;

type Places = Record<StudioPlace, [number, number, number]>;

export const STUDIO_FRAMES = {
  landscape: { label: "16:9", width: 1920, height: 1080 },
  portrait: { label: "9:16", width: 1080, height: 1920 },
} as const;
export type StudioFrame = keyof typeof STUDIO_FRAMES;

interface PortraitFraming {
  distance: number;
  turn: number;
  tilt: number;
}

export interface StudioTake {
  label: string;
  shot: string;
  cast: readonly StudioSubject[];
  realmLevel?: number;
  light: StudioLight;
  sun: [number, number, number] | null;
  portrait: PortraitFraming;
  path: (places: Places) => StudioPath;
}

const above = ([x, y, z]: [number, number, number], height: number): [number, number, number] => [x, y + height, z];
const along = (a: [number, number, number], b: [number, number, number], share: number): [number, number, number] => [
  a[0] + (b[0] - a[0]) * share,
  a[1] + (b[1] - a[1]) * share,
  a[2] + (b[2] - a[2]) * share,
];
const between = (a: [number, number, number], b: [number, number, number]) => along(a, b, 0.5);

const reframe = (key: StudioKey, portrait: PortraitFraming): StudioKey => ({
  ...key,
  ...(key.distance !== undefined && { distance: key.distance * portrait.distance }),
  ...(key.turn !== undefined && { turn: key.turn + portrait.turn }),
  ...(key.tilt !== undefined && { tilt: key.tilt + portrait.tilt }),
});

export function takePath(take: StudioTake, places: Places, frame: StudioFrame): StudioPath {
  const path = take.path(places);
  if (frame === "landscape") return path;
  return { ...path, keys: path.keys.map((key) => reframe(key, take.portrait)) };
}

const BATTLE_RESULTS: readonly StudioBattleResult[] = [
  { attacker: { before: 100, after: 80 }, defender: { before: 60, after: 0 } },
  { attacker: { before: 100, after: 0 }, defender: { before: 120, after: 70 } },
  { attacker: { before: 100, after: 70 }, defender: { before: 100, after: 0 } },
  { attacker: { before: 80, after: 60 }, defender: { before: 90, after: 0 } },
  { attacker: { before: 100, after: 60 }, defender: { before: 100, after: 40 } },
];
const ASPECT_INTRO_SECONDS = 5;

export const STUDIO_TAKES = {
  "hyperstructure-rise": {
    label: "Hyperstructure rising",
    shot: "A low push-in on a long lens as the tower rises in four contributions, then a crane up and out as it completes.",
    cast: ["hyperstructure"],
    light: "noon",
    sun: null,
    portrait: { distance: 1.1, turn: 0, tilt: -4 },
    path: ({ hyperstructure }) => ({
      keys: [
        { t: 0, target: above(hyperstructure, 0.8), distance: 11, tilt: 82, turn: -28, fov: 22, bokeh: 1.6 },
        { t: 5.2, target: above(hyperstructure, 1.6), distance: 9, tilt: 76, turn: -8, fov: 26, ease: "inOut" },
        {
          t: 9,
          target: above(hyperstructure, 2.6),
          distance: 12,
          tilt: 62,
          turn: 14,
          fov: 32,
          bokeh: 0.4,
          ease: "out",
        },
      ],
      cues: [
        { at: 1, trigger: "rise", args: { progress: 30 } },
        { at: 2.4, trigger: "rise", args: { progress: 60 } },
        { at: 3.8, trigger: "rise", args: { progress: 90 } },
        { at: 5.4, trigger: "rise", args: { progress: 100 } },
      ],
    }),
  },
  battle: {
    label: "Battle lines",
    shot: "A long lens down a battle line of five fights, armies against armies and against beasts, run from its middle out; both sides strike and the beaten fall, as the camera pushes in low.",
    cast: ["battle"],
    light: "afternoon",
    sun: null,
    portrait: { distance: 0.85, turn: 0, tilt: -8 },
    path: ({ attacker, defender }) => ({
      keys: [
        {
          t: 0,
          target: above(between(attacker, defender), 0.4),
          distance: 12,
          tilt: 75,
          turn: -14,
          fov: 18,
          bokeh: 1.8,
        },
        { t: 7, distance: 9, tilt: 77, turn: -6, fov: 21, bokeh: 2.2 },
      ],
      cues: [2, 1, 3, 0, 4].map((pair, order) => ({
        at: 1 + order * 0.4,
        trigger: "attack",
        args: { pair, result: BATTLE_RESULTS[pair] },
      })),
    }),
  },
  "aspect-castles": {
    label: "The four Aspects' castles",
    shot: "A long lens holds on each of the four Season 1 castles at their last level, under its Aspect's banners, then glides to the next.",
    cast: ["castles"],
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 0.8, turn: 0, tilt: -4 },
    path: ({ firstCastle, lastCastle }) => ({
      keys: aspects.flatMap((_, castle) => {
        const target = above(along(firstCastle, lastCastle, castle / (aspects.length - 1)), 1);
        const turn = -10 + castle * 6;
        return [
          { t: castle * 3, target, distance: 9, tilt: 82, turn, fov: 24, bokeh: 1.2 },
          { t: castle * 3 + 2, target, distance: 8.4, tilt: 82, turn: turn + 3, ease: "linear" as const },
        ];
      }),
      cues: [],
    }),
  },
  buildings: {
    label: "The realm's buildings",
    shot: "A long lens holds low on each of the realm's buildings in turn, then glides to the next.",
    cast: ["buildings"],
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 1.1, turn: 0, tilt: -4 },
    path: ({ firstBuilding, lastBuilding }) => ({
      keys: STUDIO_PLACES.buildings.flatMap((_, building, row) => {
        const target = above(along(firstBuilding, lastBuilding, building / (row.length - 1)), 0.5);
        const turn = 8 - building * 2;
        return [
          { t: building * 2.2, target, distance: 5.5, tilt: 80, turn, fov: 26, bokeh: 1.4 },
          { t: building * 2.2 + 1.5, target, distance: 5.1, tilt: 80, turn: turn + 3, ease: "linear" as const },
        ];
      }),
      cues: [],
    }),
  },
  "armies-marching": {
    label: "Armies on the march",
    shot: "A tracking shot close beside a column of twelve armies in three ranks walking the map, low on a long lens, craning up as they pass.",
    cast: ["column"],
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 1.2, turn: 60, tilt: -4 },
    path: ({ columnFrom, columnTo }) => ({
      keys: [
        { t: 0, target: above(columnFrom, 0.5), distance: 6, tilt: 81, turn: -12, fov: 28, bokeh: 1.4 },
        { t: 6, target: above(columnTo, 0.5), distance: 6.5, tilt: 76, turn: 4, fov: 28, ease: "linear" },
        { t: 8.5, target: above(columnTo, 0.7), distance: 9, tilt: 66, turn: 14, fov: 30, bokeh: 0.8, ease: "out" },
      ],
      cues: [{ at: 0.6, trigger: "march" }],
    }),
  },
  "under-banners": {
    label: "Armies gathering under their banner",
    shot: "Five armies march in and gather round their Aspect's standard, as the camera pushes in low under the banner.",
    cast: ["banner"],
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 0.9, turn: 0, tilt: -4 },
    path: ({ banner }) => ({
      keys: [
        { t: 0, target: above(banner, 1.1), distance: 14, tilt: 78, turn: -24, fov: 26, bokeh: 1.2 },
        { t: 7.5, target: above(banner, 1.5), distance: 7, tilt: 85, turn: 8, fov: 30, bokeh: 1.8 },
      ],
      cues: [{ at: 0.5, trigger: "muster" }],
    }),
  },
  explorer: {
    label: "A lone explorer in the Mist",
    shot: "Above and behind a lone Knight as he walks off the known land into the Mist; it clears hex by hex round him and gives up a Rift and a Fragment Mine.",
    cast: ["explorer"],
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 1.1, turn: 0, tilt: -4 },
    path: ({ explorerFrom, explorerTo }) => ({
      keys: [
        { t: 0, target: above(explorerFrom, 0.6), distance: 6, tilt: 66, turn: 80, fov: 32, bokeh: 1.2 },
        {
          t: 4,
          target: above(along(explorerFrom, explorerTo, 0.4), 0.6),
          distance: 7.5,
          tilt: 62,
          turn: 90,
          fov: 32,
          ease: "linear",
        },
        {
          t: 9,
          target: above(along(explorerFrom, explorerTo, 0.85), 0.8),
          distance: 10,
          tilt: 56,
          turn: 100,
          fov: 32,
          bokeh: 0.8,
          ease: "out",
        },
      ],
      cues: [{ at: 0.6, trigger: "explore" }],
    }),
  },
  "aspect-intros": {
    label: "The four Aspects, one by one",
    shot: "Four short intros cut together, one per Aspect: a low push-in on its castle under its banners, craning up as it fills the frame.",
    cast: ["castles"],
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 1, turn: 0, tilt: -4 },
    path: ({ firstCastle, lastCastle }) => ({
      keys: aspects.flatMap((_, castle) => {
        const at = along(firstCastle, lastCastle, castle / (aspects.length - 1));
        const start = castle * ASPECT_INTRO_SECONDS;
        return [
          { t: start, target: above(at, 0.6), distance: 11, tilt: 84, turn: -30, fov: 22, bokeh: 1.6 },
          {
            t: start + ASPECT_INTRO_SECONDS,
            target: above(at, 1.6),
            distance: 7,
            tilt: 75,
            turn: 8,
            fov: 28,
            bokeh: 1,
            ease: "inOut" as const,
          },
        ];
      }),
      cues: [],
    }),
  },
  "aspects-face-off": {
    label: "The four Aspects facing off",
    shot: "Three armies of each Aspect, in its colours, advance on a clearing from four sides and halt face to face, as the camera circles low.",
    cast: ["rivals"],
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 1.2, turn: 0, tilt: -4 },
    path: ({ faceOff }) => ({
      keys: [
        { t: 0, target: above(faceOff, 0.5), distance: 9, tilt: 80, turn: -40, fov: 30, bokeh: 1.2 },
        { t: 5, target: above(faceOff, 0.5), distance: 7.5, tilt: 79, turn: 10, fov: 30, ease: "linear" },
        { t: 9, target: above(faceOff, 0.6), distance: 7, tilt: 76, turn: 50, fov: 30, bokeh: 0.8, ease: "out" },
      ],
      cues: [{ at: 0.8, trigger: "advance" }],
    }),
  },
  mist: {
    label: "The Mist consuming the world",
    shot: "Close on a spire as the season ends: its orb bursts, and the camera draws back as the Mist rolls over everything but one realm.",
    cast: ["veil"],
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 1.2, turn: 0, tilt: 0 },
    path: ({ realm, spire }) => ({
      keys: [
        { t: 0, target: above(spire, 1.4), distance: 9, tilt: 66, turn: -24, fov: 34 },
        { t: 3.6, target: above(spire, 1.2), distance: 10, tilt: 64, turn: -16, fov: 34, ease: "linear" },
        {
          t: 7.6,
          target: above(along(spire, realm, 0.6), 0.6),
          distance: 17,
          tilt: 57,
          turn: -4,
          fov: 34,
          ease: "inOut",
        },
        { t: 11, target: above(realm, 0.5), distance: 22, tilt: 52, turn: 6, fov: 34, ease: "out" },
      ],
      cues: [{ at: 1.2, trigger: "mist" }],
    }),
  },
  king: {
    label: "A Knight over his realm",
    shot: "Low behind a Knight's shoulder as he looks out on his realm at its last level, the crane rising behind him and keeping him in the foreground.",
    cast: ["realm", "king"],
    realmLevel: BASE_REALM_KIT_LEVELS.length - 1,
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 1.1, turn: 0, tilt: -4 },
    path: ({ king, realm }) => ({
      keys: [
        { t: 0, target: above(along(king, realm, 0.2), 0.9), distance: 3.4, tilt: 85, turn: -12, fov: 34, bokeh: 1.6 },
        {
          t: 4.5,
          target: above(along(king, realm, 0.3), 1.1),
          distance: 5,
          tilt: 83,
          turn: -4,
          fov: 32,
          ease: "inOut",
        },
        {
          t: 7.5,
          target: above(along(king, realm, 0.35), 1.3),
          distance: 6.2,
          tilt: 81,
          turn: 4,
          fov: 32,
          bokeh: 0.8,
          ease: "out",
        },
      ],
      cues: [],
    }),
  },
  founding: {
    label: "Founding a realm",
    shot: "A low push-in on an empty hex at the land's edge: dust bursts and a new Settlement rises out of the ground.",
    cast: ["realm"],
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 1.1, turn: 0, tilt: -4 },
    path: ({ realm }) => ({
      keys: [
        { t: 0, target: above(realm, 0.3), distance: 7, tilt: 82, turn: -22, fov: 24, bokeh: 1.4 },
        { t: 3.6, target: above(realm, 0.5), distance: 4.6, tilt: 80, turn: -6, fov: 26, ease: "inOut" },
        { t: 6.5, target: above(realm, 0.6), distance: 5.3, tilt: 77, turn: 6, fov: 28, bokeh: 0.8, ease: "out" },
      ],
      cues: [{ at: 0, trigger: "found", args: { after: 1.6 } }],
    }),
  },
  "realm-tiers": {
    label: "Realm through its tiers",
    shot: "A low crane circling one realm in late light: each level sinks in dust and the next rises, the camera backing away to hold it whole.",
    cast: ["realm", "guard"],
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 1.2, turn: 0, tilt: 0 },
    path: ({ realm }) => ({
      keys: [
        { t: 0, target: above(realm, 0.9), distance: 5.2, tilt: 86, turn: -30, fov: 30, bokeh: 1.6 },
        { t: 10.4, target: above(realm, 1.6), distance: 8, tilt: 85, turn: 20 },
      ],
      cues: [2.2, 4.8, 7.4].map((at, index) => ({ at, trigger: "realm", args: { level: index + 1 } })),
    }),
  },
} satisfies Record<string, StudioTake>;

type StudioTakeName = keyof typeof STUDIO_TAKES;

export const isStudioTake = (name: string | null): name is StudioTakeName =>
  name !== null && Object.hasOwn(STUDIO_TAKES, name);

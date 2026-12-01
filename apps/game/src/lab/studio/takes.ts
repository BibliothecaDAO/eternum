import { DAY_PHASE_PROGRESS } from "@/utils/cycle-progress";

import type { StudioKey, StudioPath } from "./camera-path";
import type { StudioPlace } from "./fixture";
import type { StudioSubject } from "./stage";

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
}

interface StudioTake {
  label: string;
  shot: string;
  cast: readonly StudioSubject[];
  light: StudioLight;
  sun: [number, number, number] | null;
  portrait: PortraitFraming;
  path: (places: Places) => StudioPath;
}

const above = ([x, y, z]: [number, number, number], height: number): [number, number, number] => [x, y + height, z];
const between = (a: [number, number, number], b: [number, number, number]): [number, number, number] => [
  (a[0] + b[0]) / 2,
  (a[1] + b[1]) / 2,
  (a[2] + b[2]) / 2,
];

const reframe = (key: StudioKey, portrait: PortraitFraming): StudioKey => ({
  ...key,
  ...(key.distance !== undefined && { distance: key.distance * portrait.distance }),
  ...(key.turn !== undefined && { turn: key.turn + portrait.turn }),
});

export function takePath(take: StudioTake, places: Places, frame: StudioFrame): StudioPath {
  const path = take.path(places);
  if (frame === "landscape") return path;
  return { ...path, keys: path.keys.map((key) => reframe(key, take.portrait)) };
}

export const STUDIO_TAKES = {
  "hyperstructure-rise": {
    label: "Hyperstructure rising",
    shot: "A low push-in on a long lens as the tower rises in four contributions, then a crane up and out as it completes.",
    cast: ["hyperstructure"],
    light: "noon",
    sun: null,
    portrait: { distance: 1.15, turn: 0 },
    path: ({ hyperstructure }) => ({
      keys: [
        { t: 0, target: above(hyperstructure, 0.8), distance: 11, tilt: 82, turn: -28, fov: 22, bokeh: 1.6 },
        { t: 5.2, target: above(hyperstructure, 1.6), distance: 9, tilt: 76, turn: -8, fov: 26, ease: "inOut" },
        {
          t: 9,
          target: above(hyperstructure, 2.6),
          distance: 16,
          tilt: 58,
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
    label: "Battle up close",
    shot: "A ground-level push-in on a long lens, the background soft: the attacker strikes and the defender falls.",
    cast: ["battle"],
    light: "noon",
    sun: null,
    portrait: { distance: 1.25, turn: 38 },
    path: ({ attacker, defender }) => ({
      keys: [
        {
          t: 0,
          target: above(between(attacker, defender), 0.45),
          distance: 13,
          tilt: 80,
          turn: -16,
          fov: 20,
          bokeh: 2,
        },
        { t: 6, distance: 7, turn: 6, fov: 24, bokeh: 2.4, ease: "out" },
      ],
      cues: [
        { at: 1.2, trigger: "attack" },
        { at: 3.6, trigger: "defeat" },
      ],
    }),
  },
  explore: {
    label: "Exploration",
    shot: "A crane down from high over the fog onto the explorer's shoulder, tracking it as it uncovers three hexes.",
    cast: ["explorer"],
    light: "noon",
    sun: null,
    portrait: { distance: 1.2, turn: 0 },
    path: ({ exploreStart }) => ({
      keys: [
        { t: 0, target: exploreStart, distance: 30, tilt: 30, turn: 168, fov: 36 },
        {
          t: 7,
          target: [exploreStart[0] - 1, exploreStart[1], exploreStart[2] + 4.5],
          distance: 8,
          tilt: 66,
          turn: 172,
          fov: 30,
          bokeh: 1.2,
        },
      ],
      cues: [
        { at: 0.8, trigger: "explore" },
        { at: 2.6, trigger: "explore" },
        { at: 4.4, trigger: "explore" },
      ],
    }),
  },
  "realm-tiers": {
    label: "Realm through its tiers",
    shot: "A low crane circling one realm in late light: each level sinks in dust and the next rises, the camera backing away to hold it whole.",
    cast: ["realm", "guard"],
    light: "afternoon",
    sun: [-11, 7, 5],
    portrait: { distance: 1.2, turn: 0 },
    path: ({ realm }) => ({
      keys: [
        { t: 0, target: above(realm, 0.9), distance: 5.2, tilt: 86, turn: -30, fov: 30, bokeh: 1.6 },
        { t: 2.2, target: above(realm, 1), distance: 5.8, tilt: 85, turn: -20 },
        { t: 4.8, target: above(realm, 1.2), distance: 6.8, tilt: 84, turn: -8, ease: "linear" },
        { t: 7.4, target: above(realm, 1.5), distance: 7.8, tilt: 84, turn: 4, ease: "linear" },
        { t: 10.4, target: above(realm, 1.6), distance: 8, tilt: 85, turn: 20, ease: "out" },
      ],
      cues: [2.2, 4.8, 7.4].map((at, index) => ({ at, trigger: "realm", args: { level: index + 1 } })),
    }),
  },
  establisher: {
    label: "Wide establisher",
    shot: "A high crane pulling up and out over the whole set: realm, tower, armies and the fog's edge, lightning on the far hills.",
    cast: ["realm", "hyperstructure", "battle", "explorer"],
    light: "noon",
    sun: null,
    portrait: { distance: 1.4, turn: 0 },
    path: ({ realm, hyperstructure }) => ({
      keys: [
        { t: 0, target: above(realm, 0.5), distance: 12, tilt: 68, turn: -20, fov: 32 },
        { t: 9, target: between(realm, hyperstructure), distance: 42, tilt: 50, turn: 8, fov: 36 },
      ],
      cues: [{ at: 7, trigger: "strike" }],
    }),
  },
} satisfies Record<string, StudioTake>;

type StudioTakeName = keyof typeof STUDIO_TAKES;

export const isStudioTake = (name: string | null): name is StudioTakeName =>
  name !== null && Object.hasOwn(STUDIO_TAKES, name);

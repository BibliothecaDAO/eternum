import { TROOP_TIERS, TroopType } from "@bibliothecadao/types";

import type { LabClock } from "@/three/debug/lab-world";
import { WeatherType } from "@/three/managers/weather-manager";

import type { StudioTroop } from "./armies";
import { pathDuration, type StudioPath, type StudioPose } from "./camera-path";
import { STUDIO_TRIGGERS, type StudioStage, type StudioTrigger } from "./stage";
import {
  STUDIO_FRAMES,
  STUDIO_LIGHTS,
  STUDIO_TAKES,
  isStudioTake,
  takePath,
  type StudioFrame,
  type StudioLight,
  type StudioTake,
} from "./takes";

export const STUDIO_TROOPS = {
  knight: TroopType.Knight,
  archer: TroopType.Archer,
  paladin: TroopType.Paladin,
} as const;

const RECORD_TAIL_SECONDS = 0.6;
const RECORD_SEED = 20261201;

type TroopName = keyof typeof STUDIO_TROOPS;
type TroopChoice = { type?: TroopName; tier?: 1 | 2 | 3 };

export interface StudioWorld {
  strike(): void;
  setClock(clock: LabClock): void;
  setLight(cycleProgress: number): void;
  setWeather(weather: WeatherType): void;
  setSun(from: [number, number, number] | null): void;
  hold(held: boolean): void;
  frame(seconds: number): Promise<Blob>;
}

export interface StudioRecording {
  take: string;
  frame: StudioFrame;
  fps: number;
  sink: string;
}

export function createStudioBridge(
  stage: StudioStage,
  world: StudioWorld,
  view: {
    setClean(clean: boolean): void;
    setTake(take: string | null): void;
    setLight(light: StudioLight): void;
    frame(): StudioFrame;
  },
) {
  let clock: LabClock = { scale: 1 };
  const trigger = (name: string, args: Record<string, unknown> = {}) => {
    if (!isStudioTrigger(name)) throw new Error(`Unknown studio trigger: ${name}`);
    if (name === "strike") world.strike();
    else stage.trigger(name, args);
  };
  let rolling = 0;
  const roll = async (label: string, path: StudioPath) => {
    const playback = ++rolling;
    view.setTake(label);
    const live = await stage.play(path);
    if (live && playback === rolling) view.setTake(null);
  };
  const lightSet = (light: StudioLight, sun: [number, number, number] | null) => {
    world.setLight(STUDIO_LIGHTS[light]);
    world.setSun(sun);
    view.setLight(light);
  };
  const takeOnSet = (name: string, frame: StudioFrame) => {
    if (!isStudioTake(name)) throw new Error(`Unknown studio take: ${name}`);
    const take: StudioTake = STUDIO_TAKES[name];
    stage.reset(take.cast, take.realmLevel);
    lightSet(take.light, take.sun);
    return takePath(take, stage.places(), frame);
  };
  const record = async ({ take, frame, fps, sink }: StudioRecording) => {
    const random = Math.random;
    const now = performance.now;
    let recordedMs = performance.now();
    Math.random = seededRandom(RECORD_SEED);
    performance.now = () => recordedMs;
    world.hold(true);
    world.setClock({ scale: 1 });
    try {
      const path = takeOnSet(take, frame);
      await stage.castReady();
      const frames = Math.ceil((pathDuration(path) + RECORD_TAIL_SECONDS) * fps);
      const played = roll(take, path);
      await world.frame(0);
      for (let index = 0; index < frames; index += 1) {
        recordedMs += 1000 / fps;
        const body = await world.frame(1 / fps);
        const response = await fetch(`${sink}/${index}`, { method: "POST", body });
        if (!response.ok) throw new Error(`The recorder refused frame ${index}: ${response.status}`);
      }
      stage.stop();
      await played;
      return { frames, fps, seconds: frames / fps };
    } finally {
      Math.random = random;
      performance.now = now;
      world.setClock(clock);
      world.hold(false);
    }
  };
  return {
    version: 2,
    trigger,
    take: (name: string) => {
      const path = takeOnSet(name, view.frame());
      return stage.isCastReady() ? roll(name, path) : stage.castReady().then(() => roll(name, path));
    },
    takes: () => Object.keys(STUDIO_TAKES),
    frames: () => STUDIO_FRAMES,
    triggers: () => [...STUDIO_TRIGGERS],
    path: (path: StudioPath) => roll("path", path),
    record,
    stop: () => stage.stop(),
    reset: () => {
      stage.reset();
      lightSet("noon", null);
    },
    pose: (pose?: Partial<StudioPose>) => {
      if (pose) stage.setPose({ ...stage.pose(), ...pose });
      return stage.pose();
    },
    places: () => stage.places(),
    troops: (troops: { attacker?: TroopChoice; defender?: TroopChoice }) =>
      stage.setTroops({
        ...(troops.attacker && { attacker: resolveTroop(troops.attacker, stage.status().troops.attacker) }),
        ...(troops.defender && { defender: resolveTroop(troops.defender, stage.status().troops.defender) }),
      }),
    time: (next: { scale?: number }) => {
      clock = { scale: Math.min(2, Math.max(0.05, next.scale ?? clock.scale)) };
      world.setClock(clock);
      return clock;
    },
    light: (light: StudioLight) => lightSet(light, null),
    weather: (weather: `${WeatherType}`) => world.setWeather(weather as WeatherType),
    clean: (clean = true) => view.setClean(clean),
    status: () => ({ ...stage.status(), clock, pose: stage.pose(), frame: view.frame() }),
  };
}

export type StudioBridge = ReturnType<typeof createStudioBridge>;

const isStudioTrigger = (name: string): name is StudioTrigger => STUDIO_TRIGGERS.includes(name as StudioTrigger);

function resolveTroop(choice: TroopChoice, current: StudioTroop): StudioTroop {
  return {
    category: choice.type ? STUDIO_TROOPS[choice.type] : current.category,
    tier: choice.tier ? TROOP_TIERS[choice.tier - 1]! : current.tier,
  };
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

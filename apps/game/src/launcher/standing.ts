import { create } from "zustand";

import type { Launcher } from "@/three/launcher/launcher";
import type { Place, PlaceFiles } from "@/three/launcher/place";
import type { SeasonPlace } from "@/three/launcher/season";
import type { SkinsPlace } from "@/three/launcher/skins";
import { IS_MOBILE } from "@/ui/config";
import { nextFrameOrTimeout } from "@/utils/frame-or-timeout";
import { lateLoads } from "@/utils/late-loads";

export type PlaceName =
  | "home"
  | "islands"
  | "gate"
  | "before"
  | "founding"
  | "victory"
  | "shop"
  | "skins"
  | "hall"
  | "season";

export const PLACE_FILES = {
  home: () => lateLoads.load(() => import("@/three/launcher/home")).then(({ homePlace }) => homePlace),
  islands: () => lateLoads.load(() => import("@/three/launcher/islands")).then(({ islandsPlace }) => islandsPlace),
  gate: () => lateLoads.load(() => import("@/three/launcher/gate")).then(({ gatePlace }) => gatePlace),
  before: () => lateLoads.load(() => import("@/three/launcher/before")).then(({ beforePlace }) => beforePlace),
  founding: () => lateLoads.load(() => import("@/three/launcher/founding")).then(({ foundingPlace }) => foundingPlace),
  victory: () => lateLoads.load(() => import("@/three/launcher/victory")).then(({ victoryPlace }) => victoryPlace),
  shop: () => lateLoads.load(() => import("@/three/launcher/shop")).then(({ shopPlace }) => shopPlace),
  skins: () => lateLoads.load(() => import("@/three/launcher/skins")).then(({ skinsPlace }) => skinsPlace),
  hall: () => lateLoads.load(() => import("@/three/launcher/hall")).then(({ hallPlace }) => hallPlace),
  season: () => lateLoads.load(() => import("@/three/launcher/season")).then(({ seasonPlace }) => seasonPlace),
} as const satisfies Record<PlaceName, () => Promise<PlaceFiles>>;

interface StandingState {
  wanted: PlaceName | null;
  standing: { name: PlaceName; place: Place } | null;
  blocked: boolean;
}

export const useStandingPlace = create<StandingState>()(() => ({ wanted: null, standing: null, blocked: false }));

interface PlacesOfTheirOwn {
  season: SeasonPlace;
  skins: SkinsPlace;
}

export const useBuiltPlace = <Name extends keyof PlacesOfTheirOwn>(name: Name): PlacesOfTheirOwn[Name] | null =>
  useStandingPlace(({ standing }) => (standing?.name === name ? (standing.place as PlacesOfTheirOwn[Name]) : null));

let launcher: Promise<Launcher> | null = null;

const startLauncher = async (): Promise<Launcher> => {
  const [{ Launcher }, { openAppScreen }] = await Promise.all([
    lateLoads.load(() => import("@/three/launcher/launcher")),
    lateLoads.load(() => import("@/three/app-screen")),
  ]);
  return new Launcher(await openAppScreen(IS_MOBILE));
};

const openLauncher = (): Promise<Launcher> => {
  launcher ??= startLauncher().catch((error: unknown) => {
    launcher = null;
    throw error;
  });
  return launcher;
};

const isWanted = (name: PlaceName): boolean => useStandingPlace.getState().wanted === name;

export async function enterPlace(name: PlaceName): Promise<void> {
  useStandingPlace.setState({ wanted: name, blocked: false });
  try {
    const [walker, files] = await Promise.all([openLauncher(), PLACE_FILES[name]()]);
    if (!isWanted(name)) return;
    const place = await walker.goTo(files);
    if (place && isWanted(name)) useStandingPlace.setState({ standing: { name, place } });
  } catch (error) {
    console.error("launcher_place_blocked", error);
    if (isWanted(name)) useStandingPlace.setState({ blocked: true });
  }
}

export function leavePlaces(): void {
  useStandingPlace.setState({ wanted: null, standing: null });
  void pauseUnlessEntered();
}

async function pauseUnlessEntered(): Promise<void> {
  await nextFrameOrTimeout();
  const walker = await launcher;
  if (useStandingPlace.getState().wanted === null) walker?.pause();
}

export async function walkIntoMatch(): Promise<void> {
  const walker = await launcher;
  await walker?.walkOut();
}

export async function leaveLand(): Promise<void> {
  leavePlaces();
  const walker = await launcher;
  if (useStandingPlace.getState().wanted === null) walker?.leaveLand();
}

export const preparePlace = (name: PlaceName): void => {
  void PLACE_FILES[name]()
    .then((files) => files.load())
    .catch(() => undefined);
};

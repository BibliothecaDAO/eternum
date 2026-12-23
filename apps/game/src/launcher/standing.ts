import { create } from "zustand";

import type { IslandsPlace } from "@/three/launcher/islands";
import type { Launcher } from "@/three/launcher/launcher";
import type { Place, PlaceFiles } from "@/three/launcher/place";
import type { SeasonPlace } from "@/three/launcher/season";
import type { SkinsPlace } from "@/three/launcher/skins";
import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { GraphicsBlockedError } from "@/three/renderer-backend";
import { IS_MOBILE } from "@/ui/config";
import { iconUrl } from "@/ui/design-system/icon-meaning";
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

const PLACE_FILES = {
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

type PlaceTrouble = "blocked" | "failed";

export interface StandingPlace {
  name: PlaceName;
  place: Place;
}

interface StandingState {
  wanted: PlaceName | null;
  standing: StandingPlace | null;
  drawn: boolean;
  share: number;
  trouble: PlaceTrouble | null;
  leftMatch: boolean;
}

export const useStandingPlace = create<StandingState>()(() => ({
  wanted: null,
  standing: null,
  drawn: false,
  share: 0.2,
  trouble: null,
  leftMatch: false,
}));

interface PlacesOfTheirOwn {
  islands: IslandsPlace;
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
  return new Launcher(await openAppScreen(IS_MOBILE, wantsLessMotion), iconUrl("order-brilliance"));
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
  useStandingPlace.setState(({ leftMatch }) => ({
    wanted: name,
    trouble: null,
    share: 0.3,
    leftMatch: leftMatch && name === "home",
  }));
  try {
    const [walker, files] = await Promise.all([openLauncher(), PLACE_FILES[name]()]);
    if (!isWanted(name)) return;
    useStandingPlace.setState({ share: 0.5 });
    const place = await walker.goTo(files, {
      loaded: () => useStandingPlace.setState({ share: 0.8 }),
      covered: () => useStandingPlace.setState({ standing: null, drawn: true }),
    });
    if (place && isWanted(name)) useStandingPlace.setState({ standing: { name, place }, drawn: true, share: 1 });
  } catch (error) {
    console.error("launcher_place_failed", error);
    const trouble = error instanceof GraphicsBlockedError ? "blocked" : "failed";
    if (isWanted(name)) useStandingPlace.setState({ trouble });
  }
}

export const dropStandingPlace = (): void => useStandingPlace.setState({ standing: null });

export function leavePlaces(): void {
  useStandingPlace.setState({ wanted: null });
  void pauseUnlessEntered();
}

async function pauseUnlessEntered(): Promise<void> {
  await nextFrameOrTimeout();
  const walker = await launcher;
  if (useStandingPlace.getState().wanted !== null) return;
  walker?.pause();
  useStandingPlace.setState({ drawn: false });
}

export async function walkIntoMatch(): Promise<void> {
  const walker = await launcher;
  await walker?.leavePlace();
}

export function endTravelTo(name: PlaceName): void {
  if (isWanted(name)) void launcher?.then((walker) => walker.endTravel());
}

export async function leaveLand(): Promise<void> {
  leavePlaces();
  useStandingPlace.setState({ leftMatch: true });
  const walker = await launcher;
  if (useStandingPlace.getState().wanted !== null) return;
  walker?.leaveLand();
  useStandingPlace.setState({ drawn: false });
}

export const prepareNeighbours = (name: PlaceName, neighbours: readonly PlaceName[]): void => {
  void openLauncher()
    .then((walker) =>
      walker.buildAhead(
        neighbours.map((neighbour) => PLACE_FILES[neighbour]),
        () => isWanted(name),
      ),
    )
    .catch(() => undefined);
};

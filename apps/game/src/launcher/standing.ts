import { iconUrl } from "@/ui/design-system/icon-meaning";
import { create } from "zustand";

import type { GamesPlace } from "@/three/launcher/games";
import type { HomeWithHall } from "@/three/launcher/home";
import type { LandPlace } from "@/three/launcher/land";
import type { Launcher } from "@/three/launcher/launcher";
import type { Place, PlaceFiles } from "@/three/launcher/place";
import type { SeasonPlace } from "@/three/launcher/season";
import type { HomePlace } from "@/three/launcher/skins";
import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { drawsOnAPhone } from "@/three/render-profile";
import { GraphicsBlockedError } from "@/three/renderer-backend";
import { IS_MOBILE } from "@/ui/config";
import { nextFrameOrTimeout } from "@/utils/frame-or-timeout";
import { lateLoads } from "@/utils/late-loads";

import { letGoOfTheGate, useCrossing } from "./gate/crossing";
import { oneEntryAtATime } from "./one-entry";

export type PlaceName =
  | "home"
  | "games"
  | "gate"
  | "before"
  | "creation"
  | "victory"
  | "shop"
  | "skins"
  | "hall"
  | "season";

const gamesFiles = () => lateLoads.load(() => import("@/three/launcher/games")).then(({ gamesPlace }) => gamesPlace);
const homeFiles = () => lateLoads.load(() => import("@/three/launcher/home")).then(({ homePlace }) => homePlace);

const PLACE_FILES = {
  home: homeFiles,
  games: gamesFiles,
  gate: gamesFiles,
  before: homeFiles,
  creation: () => lateLoads.load(() => import("@/three/launcher/founding")).then(({ foundingPlace }) => foundingPlace),
  victory: () => lateLoads.load(() => import("@/three/launcher/victory")).then(({ victoryPlace }) => victoryPlace),
  shop: homeFiles,
  skins: homeFiles,
  hall: homeFiles,
  season: homeFiles,
} as const satisfies Record<PlaceName, () => Promise<PlaceFiles>>;

const SAME_STOP: Partial<Record<PlaceName, PlaceName>> = { before: "season", gate: "games" };
const stopOf = (name: PlaceName): string => SAME_STOP[name] ?? name;

const NEIGHBOURS: Partial<Record<PlaceName, readonly PlaceName[]>> = {
  home: ["games", "shop", "season", "hall"],
  creation: ["gate"],
};
const neighboursOf = (name: PlaceName): readonly PlaceName[] => NEIGHBOURS[name] ?? [];
const ENTRANCES: readonly PlaceName[] = ["home", "skins", ...neighboursOf("home")];
const OPENING_PLACES: readonly PlaceName[] = [...new Set([...ENTRANCES, ...ENTRANCES.flatMap(neighboursOf)])];
const OPENING_SHARE = { begun: 0.2, places: 0.75, match: 0.05 } as const;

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
  opened: boolean;
  flies: boolean;
  waits: boolean;
}

export const useStandingPlace = create<StandingState>()(() => ({
  wanted: null,
  standing: null,
  drawn: false,
  share: 0.2,
  trouble: null,
  opened: false,
  flies: false,
  waits: false,
}));

export const waitsForAPlace = ({ wanted, opened, standing }: StandingState): boolean =>
  wanted !== null && opened && standing === null;

export const useHasLanded = (): boolean => useStandingPlace(({ flies }) => !flies);

interface PlacesOfTheirOwn {
  creation: LandPlace;
  hall: HomeWithHall;
  games: GamesPlace;
  gate: GamesPlace;
  season: SeasonPlace;
  before: SeasonPlace;
  home: HomePlace;
  skins: HomePlace;
}

export const useBuiltPlace = <Name extends keyof PlacesOfTheirOwn>(name: Name): PlacesOfTheirOwn[Name] | null =>
  useStandingPlace(({ standing }) => (standing?.name === name ? (standing.place as PlacesOfTheirOwn[Name]) : null));

let launcher: Promise<Launcher> | null = null;

const startLauncher = async (): Promise<Launcher> => {
  const [{ Launcher }, { openAppScreen }] = await Promise.all([
    lateLoads.load(() => import("@/three/launcher/launcher")),
    lateLoads.load(() => import("@/three/app-screen")),
  ]);
  const walker = new Launcher(await openAppScreen(IS_MOBILE, wantsLessMotion), iconUrl("order-brilliance"));
  if (useStandingPlace.getState().opened) walker.skipFirstScreen();
  return walker;
};

const openLauncher = (): Promise<Launcher> => {
  launcher ??= startLauncher().catch((error: unknown) => {
    launcher = null;
    throw error;
  });
  return launcher;
};

const opensTheLauncher = (name: PlaceName): boolean => !useStandingPlace.getState().opened && ENTRANCES.includes(name);

const othersOf = (name: PlaceName): PlaceName[] => OPENING_PLACES.filter((place) => place !== name);

const loadOthers = (name: PlaceName) => Promise.allSettled(othersOf(name).map((place) => PLACE_FILES[place]()));

let loadMatch: () => Promise<unknown> = async () => {};

export const loadMatchBehindFirstScreen = (load: () => Promise<unknown>): void => {
  loadMatch = load;
};

async function prepareOpening(
  walker: Launcher,
  name: PlaceName,
  othersLoading: ReturnType<typeof loadOthers>,
  isWanted: () => boolean,
) {
  const others = await othersLoading;
  const files = [
    ...new Set([
      await PLACE_FILES[name](),
      ...others.flatMap((other) => (other.status === "fulfilled" ? other.value : [])),
    ]),
  ];
  const done = { places: 0, match: 0 };
  const tell = (part: Partial<typeof done>) => {
    Object.assign(done, part);
    const { begun, places, match } = OPENING_SHARE;
    if (isWanted()) useStandingPlace.setState({ share: begun + places * done.places + match * done.match });
  };
  await Promise.all([
    walker.prepareCovered(files, stopOf(name), (share) => tell({ places: share })),
    loadMatch().then(
      () => tell({ match: 1 }),
      () => undefined,
    ),
  ]);
}

const isAskedFor = (name: PlaceName): boolean => useStandingPlace.getState().wanted === name;

const showsWhatIsEntered = (walker: Launcher, gate: PlaceFiles): boolean =>
  walker.isStandingOn(gate) && (walker.hasLandBehind || useCrossing.getState().crossing !== "waiting");

const passesInTheMist = (walker: Launcher, gate: PlaceFiles): boolean =>
  drawsOnAPhone() && useCrossing.getState().heldFor === null && !showsWhatIsEntered(walker, gate);

const CODE_COMES_WITHIN_MS = 15_000;

const filesInTime = async (name: PlaceName): Promise<PlaceFiles> => {
  let giveUp: number | undefined;
  const isLate = new Promise<never>((_, refuse) => {
    giveUp = window.setTimeout(() => refuse(new Error(`The code of ${name} did not come`)), CODE_COMES_WITHIN_MS);
  });
  return Promise.race([PLACE_FILES[name](), isLate]).finally(() => window.clearTimeout(giveUp));
};

async function walkTo(name: PlaceName, isWanted: () => boolean): Promise<void> {
  const isOpening = opensTheLauncher(name);
  const { opened } = useStandingPlace.getState();
  useStandingPlace.setState({ trouble: null, waits: opened, share: isOpening ? OPENING_SHARE.begun : 0 });
  const others = isOpening ? loadOthers(name) : null;
  try {
    const walker = await openLauncher();
    const files = await (opened ? filesInTime(name) : PLACE_FILES[name]());
    if (!isWanted()) return;
    if (name === "gate" && passesInTheMist(walker, files)) {
      if (useStandingPlace.getState().opened) await waitInTheMist(walker, isWanted);
      return;
    }
    if (others) await prepareOpening(walker, name, others, isWanted);
    if (!isWanted()) return;
    const place = await walker.goTo(files, {
      stop: stopOf(name),
      progressed: (reached) => useStandingPlace.setState(({ share }) => ({ share: Math.max(share, reached) })),
      waits: () => useStandingPlace.setState({ waits: true }),
      covered: () => {
        performance.mark(`place:waited:${name}`);
        useStandingPlace.setState({ standing: null, drawn: true });
      },
      stands: (place, flies) => {
        if (isWanted())
          useStandingPlace.setState({ standing: { name, place }, drawn: true, share: 1, flies, waits: false });
      },
      lands: () => {
        if (isAskedFor(name)) useStandingPlace.setState({ flies: false, waits: false });
      },
    });
    if (!place || !isWanted()) return;
    useStandingPlace.setState({ opened: true });
    if (others) await reportOpenedWith(walker);
  } catch (error) {
    console.error("launcher_place_failed", error);
    const trouble = error instanceof GraphicsBlockedError ? "blocked" : "failed";
    if (isWanted()) useStandingPlace.setState({ trouble, standing: null, waits: false });
  }
}

async function waitInTheMist(walker: Launcher, isWanted: () => boolean): Promise<void> {
  await walker.waitInTheMist();
  if (isWanted()) useStandingPlace.setState({ standing: null, drawn: true, opened: true });
}

export const waitForTheMatch = (): void => {
  const isWanted = () => isAskedFor("gate");
  void launcher
    ?.then(async (walker) => {
      const gate = await PLACE_FILES.gate();
      if (isWanted() && passesInTheMist(walker, gate)) await waitInTheMist(walker, isWanted);
    })
    .catch(() => undefined);
};

export const enterTheMatch = (): void => {
  letGoOfTheGate();
  waitForTheMatch();
};

async function reportOpenedWith(walker: Launcher): Promise<void> {
  const loaded = await Promise.allSettled(
    OPENING_PLACES.map(async (place) => ({ place, files: await PLACE_FILES[place]() })),
  );
  const held = loaded.flatMap((load) =>
    load.status === "fulfilled" && walker.holds(load.value.files) ? [load.value.place] : [],
  );
  performance.mark(`place:opened-with:${held.join(",")}`, { detail: { graphicsBytes: walker.graphicsBytes } });
}

const entries = oneEntryAtATime(walkTo);

export function enterPlace(name: PlaceName): Promise<void> {
  useStandingPlace.setState({ wanted: name });
  return entries.enter(name);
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
  entries.giveUp();
  walker?.pause();
  useStandingPlace.setState({ standing: null, drawn: false });
}

export async function walkIntoMatch(): Promise<void> {
  const walker = await launcher;
  await walker?.leavePlace();
}

export function pictureMatchInTheGate(): () => void {
  void launcher?.then((walker) => walker.pictureMatch(true));
  return () => void launcher?.then((walker) => walker.pictureMatch(false));
}

export const showNothingBehindTheGate = async (isWanted: () => boolean): Promise<void> => {
  const walker = await launcher;
  await walker?.showBehind(null, isWanted);
};

export function endTravelTo(name: PlaceName): void {
  if (isAskedFor(name)) void launcher?.then((walker) => walker.endTravel());
}

export async function leaveLand(): Promise<void> {
  leavePlaces();
  useStandingPlace.setState({ opened: true });
  const walker = await launcher;
  walker?.skipFirstScreen();
  if (useStandingPlace.getState().wanted !== null) return;
  if (IS_MOBILE) giveVisitedPlacesBack(walker);
  useStandingPlace.setState({ drawn: false });
}

const giveVisitedPlacesBack = (walker: Launcher | null): void => {
  walker?.leaveLand();
  performance.mark(walker?.lastMatchWasOverBudget ? "place:given-back:over-budget" : "place:given-back");
};

const GATE_WAITS_AT_MOST_MS = 15_000;

const layMeadow = async (isWanted: () => boolean): Promise<void> => {
  const [walker, files] = await Promise.all([openLauncher(), PLACE_FILES.creation()]);
  if (isWanted()) await walker.showBehind(files, isWanted);
};

const layMeadowForWhoAsks = async (isWanted: () => boolean): Promise<void> => {
  const [walker, gate] = await Promise.all([openLauncher(), PLACE_FILES.gate()]);
  if (!passesInTheMist(walker, gate)) await layMeadow(isWanted);
};

const tellMeadowNotLaid = (error: unknown): void => console.error("launcher_place_not_prepared", error);

export const buildMeadowBehindTheGate = (isWanted: () => boolean): Promise<void> =>
  layMeadow(isWanted).catch(tellMeadowNotLaid);

export const standMeadowBehindTheGate = (isWanted: () => boolean): Promise<void> =>
  Promise.race([
    layMeadowForWhoAsks(isWanted).catch(tellMeadowNotLaid),
    new Promise<void>((leave) => setTimeout(leave, GATE_WAITS_AT_MOST_MS)),
  ]);

export const prepareNeighbours = (name: PlaceName): void => {
  void openLauncher()
    .then((walker) =>
      walker.buildAhead(
        neighboursOf(name).map((neighbour) => PLACE_FILES[neighbour]),
        () => isAskedFor(name),
      ),
    )
    .catch(() => undefined);
};

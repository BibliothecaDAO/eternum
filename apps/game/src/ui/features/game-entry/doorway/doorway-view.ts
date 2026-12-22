import { words } from "@/ui/design-system/kit/words";
import type { PlayRouteBootPhase } from "@/game-entry/play-route-boot";
import type { PlayScene } from "@/play/navigation/play-route";

import { DEVICE_LIMIT_REACHED, isAccountStatePrompt } from "@/hooks/context/gameplay-account-sync";
import { failureLine } from "@/ui/design-system/kit/failure-lines";

import type { GameEntryModalPhase } from "../game-entry-phase";

/** The doorway's track (design o5): the player's account, their realm, the world map, then play. */
export type DoorwayStep = "account" | "realm" | "map" | "play";
type StepState = "done" | "running" | "waiting";

/** Who is coming through: a player, whose realm is founded or prepared on the way, or a spectator. */
export type DoorwayAudience = "player" | "spectator";

/**
 * What holds the doorway until the player acts: a sign-in, a retry after the failure the owner words, or the device
 * limit with Devices as its step. A map that could not be drawn offers the realm beside the retry, since the realm
 * view opens without it.
 */
type DoorwayBlocker =
  | { kind: "sign-in" }
  | { kind: "waiting" }
  | { kind: "no-seat" }
  | { kind: "retry"; line: string; openRealm?: true }
  | { kind: "refused"; line: string }
  | { kind: "devices" }
  | { kind: "removed" };

export type GameRefusal = "release" | "older-numbers" | "graphics-blocked";
export const REFUSAL_LINES: Record<GameRefusal, string> = {
  release: words.doorway.gameRefused,
  "older-numbers": words.doorway.gameOnOlderNumbers,
  "graphics-blocked": words.doorway.graphicsBlocked,
};

export interface DoorwayView {
  steps: { step: DoorwayStep; state: StepState }[];
  /** How far through the track the entry is, 0 to 100, for the doorway's one bar. */
  percent: number;
  blocker: DoorwayBlocker | null;
  spectating: "results" | null;
}

/** The entry's side of the doorway: before the game's route, while the account and the realm come to be. */
interface EntrySide {
  source: "entry";
  phase: GameEntryModalPhase;
  audience: DoorwayAudience;
  signedIn: boolean;
  accountError?: string | null;
  /** Founding the realm failed; its detail is in the console. */
  foundingFailed?: boolean;
  stalled?: boolean;
}

/** The play route's side: the world map booting, then the hand-off to play. */
interface BootSide {
  source: "boot";
  phase: PlayRouteBootPhase;
  audience: DoorwayAudience;
  /** Why the gameplay account could not be set up, in words for the player, when it could not. */
  accountError?: string | null;
  /** The scene that could not be set up, when the boot failed on one; none when a service did not answer. */
  failedScene?: PlayScene | null;
  /** The player's own realm is known, so its view can open without the map. */
  realmCanOpen?: boolean;
  /** The game is over and finalized, so it leads to its results instead of booting. */
  ended?: boolean;
  /** The game ran on a release this client cannot read, which no retry changes. */
  refused?: GameRefusal;
  waiting?: boolean;
  /** The share of the opening view's model loads and compiles done (model-preparation), while the map waits on them. */
  modelShare?: number;
  stalled?: boolean;
}

const SPECTATOR_STEPS: DoorwayStep[] = ["map", "play"];
const PLAYER_STEPS: DoorwayStep[] = ["account", "realm", "map", "play"];

const SIGN_IN: DoorwayBlocker = { kind: "sign-in" };
const WAITING: DoorwayBlocker = { kind: "waiting" };
const NO_SEAT: DoorwayBlocker = { kind: "no-seat" };
const tooLong = (step: DoorwayStep): DoorwayBlocker => ({
  kind: "retry",
  line: words.doorway.tooLong(words.doorway[step]),
});
const isRunning = (place: Place): boolean => !place.done && place.blocker === null && place.spectating === null;
const WORLD_DID_NOT_ANSWER: DoorwayBlocker = { kind: "retry", line: failureLine("world") };

/**
 * The doorway, drawn from the two machines an entry already runs, the entry's phases and then the play route's boot.
 * It keeps no state of its own: the step each phase stands at, and what, if anything, waits on the player. The track
 * carries on across the navigation from the entry to the game's route, so it reads as one doorway.
 */
export const doorwayView = (side: EntrySide | BootSide): DoorwayView => {
  const steps = side.audience === "spectator" ? SPECTATOR_STEPS : PLAYER_STEPS;
  const placed = side.source === "entry" ? entryPlace(side) : bootPlace(side);
  const found = side.stalled && isRunning(placed) ? { ...placed, blocker: tooLong(placed.step) } : placed;
  // A step the audience does not walk (a spectator's account) stands at the first one it does.
  const at = steps.includes(found.step) ? found : { ...found, step: steps[0] };
  const within = at.done ? 1 : side.source === "boot" && at.step === "map" ? mapShare(side) : 0;
  return {
    steps: steps.map((step) => ({ step, state: stepState(step, at.step, at.done) })),
    percent: percentAt(steps, at.step, within),
    blocker: at.blocker,
    spectating: at.spectating,
  };
};

/**
 * Each step's span of the bar, by what it waits on: the account and the realm are quick reads and one action, the map
 * is the files a slow link spends its minute on (measured: 50 of 66 s), the hand-off a moment.
 */
const STEP_SPANS: Record<DoorwayStep, number> = { account: 10, realm: 15, map: 70, play: 5 };

/** The percent done at a step `within` (0–1) of the way through it, over the steps this audience walks. */
const percentAt = (steps: DoorwayStep[], at: DoorwayStep, within: number): number => {
  const total = steps.reduce((sum, step) => sum + STEP_SPANS[step], 0);
  const before = steps.slice(0, steps.indexOf(at)).reduce((sum, step) => sum + STEP_SPANS[step], 0);
  return Math.round((100 * (before + STEP_SPANS[at] * within)) / total);
};

/** How far the map step has come: its boot phases first, then the opening view's model loads, which take the longest. */
const MAP_PHASES: Partial<Record<PlayRouteBootPhase, number>> = {
  select_world: 0,
  setup_game: 0.05,
  initial_sync: 0.1,
  seed_entry_state: 0.2,
  init_renderer: 0.25,
  wait_worldmap_ready: 0.3,
};
const mapShare = ({ phase, modelShare = 0 }: BootSide): number => {
  const start = MAP_PHASES[phase] ?? 0;
  return phase === "wait_worldmap_ready" ? start + (1 - start) * modelShare : start;
};

interface Place {
  step: DoorwayStep;
  done: boolean;
  blocker: DoorwayBlocker | null;
  spectating: DoorwayView["spectating"];
}

const place = (step: DoorwayStep, overrides: Partial<Place> = {}): Place => ({
  step,
  done: false,
  blocker: null,
  spectating: null,
  ...overrides,
});

const entryPlace = ({ phase, signedIn, accountError, foundingFailed = false }: EntrySide): Place => {
  switch (phase) {
    case "loading":
      return place("account");
    case "account":
      return place("account", { blocker: accountError ? accountBlocker(accountError) : signedIn ? null : SIGN_IN });
    case "waiting":
      return place("account", { blocker: WAITING });
    case "no-seat":
      return place("realm", { blocker: NO_SEAT });
    case "ended":
      return place("account", { done: true, spectating: "results" });
    case "settlement":
      return place("realm", { blocker: foundingFailed ? WORLD_DID_NOT_ANSWER : null });
    case "ready":
      // The realm stands; the entry now hands over to the game's route, where the map boots.
      return place("map");
    case "error":
      return place("account", { blocker: WORLD_DID_NOT_ANSWER });
  }
};

const bootPlace = ({
  phase,
  accountError,
  failedScene,
  realmCanOpen = false,
  ended = false,
  refused,
  waiting = false,
}: BootSide): Place => {
  if (ended) return place("account", { done: true, spectating: "results" });
  if (refused) return place("map", { blocker: { kind: "refused", line: REFUSAL_LINES[refused] } });
  if (waiting) return place("account", { blocker: WAITING });
  switch (phase) {
    case "normalize_route":
    case "await_account":
      return place("account");
    case "reconnect_required":
      // Signed in but the account could not be set up: signing in again would not help; the device limit has its own
      // step, anything else trying again might.
      return place("account", { blocker: accountBlocker(accountError) });
    case "select_world":
    case "setup_game":
    case "initial_sync":
    case "seed_entry_state":
    case "init_renderer":
    case "wait_worldmap_ready":
      return place("map");
    case "handoff_scene":
      return place("play");
    case "ready":
      return place("play", { done: true });
    case "error":
      return failedScene === "hex"
        ? place("play", { blocker: { kind: "retry", line: words.doorway.realmNotDrawn } })
        : place("map", { blocker: failedScene === "map" ? mapNotDrawn(realmCanOpen) : WORLD_DID_NOT_ANSWER });
  }
};

/** The map's own failure says so, and offers the realm when there is one to open. */
const mapNotDrawn = (realmCanOpen: boolean): DoorwayBlocker => ({
  kind: "retry",
  line: words.doorway.mapNotDrawn,
  ...(realmCanOpen ? { openRealm: true as const } : {}),
});

const accountBlocker = (accountError: string | null | undefined): DoorwayBlocker => {
  if (!accountError) return SIGN_IN;
  if (isAccountStatePrompt(accountError)) return { kind: "removed" };
  return accountError === DEVICE_LIMIT_REACHED ? { kind: "devices" } : { kind: "retry", line: accountError };
};

/** Steps before the one the entry stands at are done, the one it stands at runs until it is done, the rest wait. */
const stepState = (step: DoorwayStep, at: DoorwayStep, atDone: boolean): StepState => {
  const order = PLAYER_STEPS.indexOf(step) - PLAYER_STEPS.indexOf(at);
  if (order < 0 || (order === 0 && atDone)) return "done";
  return order === 0 ? "running" : "waiting";
};

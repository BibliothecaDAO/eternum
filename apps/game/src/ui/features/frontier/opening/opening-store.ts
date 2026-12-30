import { identityClient } from "@/hooks/context/identity-session";
import { gameKey, getActiveGame } from "@/runtime/world/store";
import { OPENING_MOMENT_KEY_PATTERN } from "@realms-world/identity";
import { create } from "zustand";
import type { OpeningMoment } from "./opening";
import { TUTORIAL_SKIPPED } from "./opening-state";

type Sets = { reached: ReadonlySet<string>; seen: ReadonlySet<string> };

interface OpeningStore extends Sets {
  owner: string | null;
  season: string | null;
  loaded: boolean;
  status: "signed-out" | "loading" | "ready" | "error";
  unsent: Sets;
  showing: OpeningMoment | null;
  confirmed: OpeningMoment | null;
  onDevice: boolean;
  resumed: boolean;
}

const none = (): Sets => ({ reached: new Set(), seen: new Set() });

export const useOpeningStore = create<OpeningStore>(() => ({
  owner: null,
  season: null,
  loaded: false,
  status: "signed-out",
  ...none(),
  unsent: none(),
  showing: null,
  confirmed: null,
  onDevice: false,
  resumed: false,
}));

export const openingCacheKey = (owner: string, season: string | null) =>
  `eternum:opening:${owner}:${season ?? "account"}`;

const activeSeason = (): string | null => {
  const game = getActiveGame();
  return game ? gameKey(game) : null;
};

const storageOwnerOf = (owner: string | null) => owner || "guest";

const LEGACY_TUTORIAL_SKIPPED = "tutorial:skipped";

const normalizeKey = (key: string): string | null => {
  const mapped = key === LEGACY_TUTORIAL_SKIPPED ? TUTORIAL_SKIPPED : key;
  return OPENING_MOMENT_KEY_PATTERN.test(mapped) ? mapped : null;
};

const sanitizeKeys = (items: Iterable<string>): ReadonlySet<string> => {
  const cleaned = new Set<string>();
  for (const item of items) {
    if (typeof item !== "string") continue;
    const key = normalizeKey(item);
    if (key !== null) cleaned.add(key);
  }
  return cleaned;
};

const kept = (
  owner: string | null,
  season: string | null,
): { sets: Sets; unsent: Sets; onDevice: boolean; resumed: boolean } => {
  try {
    const stored = JSON.parse(localStorage.getItem(openingCacheKey(storageOwnerOf(owner), season)) ?? "null") as {
      reached: string[];
      seen: string[];
      unsent: { reached: string[]; seen: string[] };
      complete?: boolean;
      resumed?: boolean;
    } | null;
    if (!stored) return { sets: none(), unsent: none(), onDevice: false, resumed: false };
    return {
      resumed: stored.resumed === true,
      onDevice: stored.complete === true,
      sets: { reached: sanitizeKeys(stored.reached ?? []), seen: sanitizeKeys(stored.seen ?? []) },
      unsent: { reached: sanitizeKeys(stored.unsent?.reached ?? []), seen: sanitizeKeys(stored.unsent?.seen ?? []) },
    };
  } catch {
    return { sets: none(), unsent: none(), onDevice: false, resumed: false };
  }
};

const keep = (): void => {
  const { owner, season, reached, seen, unsent, status, onDevice, resumed } = useOpeningStore.getState();
  try {
    localStorage.setItem(
      openingCacheKey(storageOwnerOf(owner), season),
      JSON.stringify({
        reached: [...reached],
        seen: [...seen],
        unsent: { reached: [...unsent.reached], seen: [...unsent.seen] },
        resumed,
        complete: status === "ready" || onDevice,
      }),
    );
  } catch {}
};

const union = (left: ReadonlySet<string>, right: Iterable<string>): ReadonlySet<string> => new Set([...left, ...right]);
const without = (left: ReadonlySet<string>, right: Iterable<string>): ReadonlySet<string> => {
  const removed = new Set(right);
  return new Set([...left].filter((moment) => !removed.has(moment)));
};

export const loadOpening = (rawOwner: string | null): Promise<void> => {
  const owner = rawOwner || null;
  const season = activeSeason();
  const current = useOpeningStore.getState();
  if (current.owner === owner && current.season === season && current.loaded) return Promise.resolve();
  const device = kept(owner, season);
  if (!owner) {
    useOpeningStore.setState({
      owner,
      season,
      loaded: true,
      status: "signed-out",
      ...device.sets,
      resumed: device.resumed,
      unsent: none(),
      showing: null,
      confirmed: null,
      onDevice: false,
    });
    return Promise.resolve();
  }
  useOpeningStore.setState({
    owner,
    season,
    loaded: true,
    status: "loading",
    ...device.sets,
    resumed: device.resumed,
    unsent: device.unsent,
    showing: null,
    confirmed: null,
    onDevice: device.onDevice,
  });
  return flush();
};

export const reachMoments = (moments: readonly string[]): Promise<void> => record({ reached: moments, seen: [] });

export const seeLine = (moment: string, closesAs = moment): Promise<void> => {
  const state = useOpeningStore.getState();
  if (state.showing === moment || state.confirmed === moment) {
    useOpeningStore.setState({
      showing: state.showing === moment ? null : state.showing,
      confirmed: state.confirmed === moment ? null : state.confirmed,
    });
  }
  return record({ reached: [], seen: [closesAs] });
};

export const commitTutorialStep = (step: {
  completed: readonly string[];
  showing: OpeningMoment | null;
  confirmed: OpeningMoment | null;
}): Promise<void> => {
  const state = useOpeningStore.getState();
  const freshSeen = [...sanitizeKeys(step.completed)].filter((moment) => !state.seen.has(moment));
  const viewChanged = state.showing !== step.showing || state.confirmed !== step.confirmed;
  if (freshSeen.length === 0 && !viewChanged) return Promise.resolve();
  useOpeningStore.setState({
    seen: freshSeen.length > 0 ? union(state.seen, freshSeen) : state.seen,
    unsent:
      state.owner && freshSeen.length > 0
        ? { reached: state.unsent.reached, seen: union(state.unsent.seen, freshSeen) }
        : state.unsent,
    showing: step.showing,
    confirmed: step.confirmed,
  });
  if (freshSeen.length > 0) keep();
  return state.owner && freshSeen.length > 0 ? flush() : Promise.resolve();
};

export const clearConfirmedTutorial = (): void => {
  if (useOpeningStore.getState().confirmed !== null) useOpeningStore.setState({ confirmed: null });
};

export const resumeTutorial = (): void => {
  useOpeningStore.setState({ resumed: true });
  keep();
};

export const skipTutorial = (): Promise<void> => {
  const { resumed } = useOpeningStore.getState();
  useOpeningStore.setState({ showing: null, confirmed: null, resumed: false });
  if (resumed) keep();
  return record({ reached: [], seen: [TUTORIAL_SKIPPED] });
};

const record = (additions: { reached: readonly string[]; seen: readonly string[] }): Promise<void> => {
  const state = useOpeningStore.getState();
  const cleanReached = [...sanitizeKeys(additions.reached)];
  const cleanSeen = [...sanitizeKeys(additions.seen)];
  const fresh = {
    reached: cleanReached.filter((moment) => !state.reached.has(moment)),
    seen: cleanSeen.filter((moment) => !state.seen.has(moment)),
  };
  if (fresh.reached.length === 0 && fresh.seen.length === 0) return Promise.resolve();
  useOpeningStore.setState({
    reached: union(state.reached, fresh.reached),
    seen: union(state.seen, fresh.seen),
    unsent: state.owner
      ? { reached: union(state.unsent.reached, fresh.reached), seen: union(state.unsent.seen, fresh.seen) }
      : none(),
  });
  keep();
  return state.owner && (fresh.reached.length > 0 || fresh.seen.length > 0) ? flush() : Promise.resolve();
};

let sending: Promise<void> | null = null;
let again = false;

export const flush = (): Promise<void> => {
  const current = useOpeningStore.getState();
  if (!current.owner || (current.status === "ready" && !hasUnsent())) return Promise.resolve();
  if (sending) {
    again = true;
    return sending;
  }
  sending = (async () => {
    try {
      do {
        again = false;
        const { owner, season } = useOpeningStore.getState();
        if (!owner) return;
        const sent = await sendOnce(owner, season);
        if (sent === "failed") return;
        if (sent === "stale") again = true;
      } while (again || hasUnsent());
    } finally {
      sending = null;
    }
  })();
  return sending;
};

const hasUnsent = (): boolean => {
  const { unsent } = useOpeningStore.getState();
  return unsent.reached.size > 0 || unsent.seen.size > 0;
};

const sendOnce = async (owner: string, season: string | null): Promise<"sent" | "failed" | "stale"> => {
  const store = useOpeningStore;
  const currentUnsent = store.getState().unsent;
  const snapshot = {
    reached: [...sanitizeKeys(currentUnsent.reached)],
    seen: [...sanitizeKeys(currentUnsent.seen)],
  };
  try {
    const held = await identityClient.addOpeningProgress(snapshot, season);
    const state = store.getState();
    if (state.owner !== owner || state.season !== season) return "stale";
    store.setState({
      status: "ready",
      reached: union(state.reached, held.reached),
      seen: union(state.seen, held.seen),
      unsent: {
        reached: without(state.unsent.reached, snapshot.reached),
        seen: without(state.unsent.seen, snapshot.seen),
      },
    });
    keep();
    return "sent";
  } catch {
    if (store.getState().owner === owner && store.getState().status !== "ready") store.setState({ status: "error" });
    return store.getState().owner === owner ? "failed" : "stale";
  }
};

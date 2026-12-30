import type { OpeningRules } from "@/ui/design-system/kit/words";
import {
  OPENING,
  OPENING_MOMENTS,
  type Milestone,
  type Opened,
  type OpeningContext,
  type OpeningMoment,
} from "./opening";

export const TUTORIAL_SKIPPED = "tutorial-skipped";

export type TutorialDisplayStatus = "showing" | "completed";

export interface TutorialDisplay {
  readonly moment: OpeningMoment;
  readonly rules: OpeningRules;
  readonly status: TutorialDisplayStatus;
  readonly closesAs: string;
}

export const reachedOnContext = (ctx: OpeningContext | null): Milestone[] => {
  if (!ctx) return [];
  const reached: Milestone[] = OPENING_MOMENTS.filter((moment) => OPENING[moment].reachedWhen(ctx));
  if (ctx.inDeep) reached.push("deep");
  return reached;
};

const MILESTONES: Milestone[] = [...OPENING_MOMENTS, "deep"];

export const openedMoments = (kept: ReadonlySet<string>, onState: readonly Milestone[]): Set<Milestone> =>
  new Set([...MILESTONES.filter((moment) => kept.has(moment)), ...onState]);

export const openedParts = (
  kept: ReadonlySet<string>,
  seen: ReadonlySet<string>,
  onState: readonly Milestone[],
): Opened => (seen.has(TUTORIAL_SKIPPED) ? "all" : openedMoments(kept, onState));

const isCompletedOnContext = (moment: OpeningMoment, ctx: OpeningContext, isShowing: boolean): boolean => {
  const entry = OPENING[moment];
  if ("completesWhen" in entry && entry.completesWhen(ctx)) return true;
  return isShowing && "completesWhileShowing" in entry && entry.completesWhileShowing(ctx);
};

const completedOnContext = (
  ctx: OpeningContext,
  showing: OpeningMoment | null,
  seen: ReadonlySet<string>,
): OpeningMoment[] =>
  OPENING_MOMENTS.filter((moment) => !seen.has(moment) && isCompletedOnContext(moment, ctx, moment === showing));

const isReady = (moment: OpeningMoment, rules: OpeningRules): boolean => {
  const entry = OPENING[moment];
  return !("readyWhen" in entry) || entry.readyWhen(rules);
};

const skipsVeteran = (moment: OpeningMoment, ctx: OpeningContext): boolean => {
  const entry = OPENING[moment];
  return "skipForVeteran" in entry && entry.skipForVeteran && ctx.isSeasonZeroVeteran;
};

const comesFirst = (moment: OpeningMoment, ctx: OpeningContext): boolean => {
  const entry = OPENING[moment];
  return "comesFirstWhen" in entry && entry.comesFirstWhen(ctx);
};

export const closesAs = (moment: OpeningMoment, ctx: OpeningContext): string => {
  const entry = OPENING[moment];
  return "closesAs" in entry ? entry.closesAs(ctx) : moment;
};

const isClosed = (moment: OpeningMoment, ctx: OpeningContext, seen: ReadonlySet<string>): boolean =>
  seen.has(moment) || seen.has(closesAs(moment, ctx));

export const activeOpeningMoment = (
  ctx: OpeningContext | null,
  rules: OpeningRules | null,
  seen: ReadonlySet<string>,
): OpeningMoment | null => {
  if (ctx === null || rules === null || seen.has(TUTORIAL_SKIPPED)) return null;
  const due = OPENING_MOMENTS.filter(
    (moment) =>
      !isClosed(moment, ctx, seen) &&
      !skipsVeteran(moment, ctx) &&
      OPENING[moment].showsWhen(ctx) &&
      isReady(moment, rules),
  );
  return due.find((moment) => comesFirst(moment, ctx)) ?? due[0] ?? null;
};

export interface TutorialTransition {
  readonly nextShowing: OpeningMoment | null;
  readonly confirmedMoment: OpeningMoment | null;
  readonly newlyCompleted: readonly OpeningMoment[];
}

export function stepTutorialMachine(input: {
  showing: OpeningMoment | null;
  confirmed: OpeningMoment | null;
  ctx: OpeningContext | null;
  rules: OpeningRules | null;
  seen: ReadonlySet<string>;
}): TutorialTransition {
  const { showing, confirmed, ctx, rules, seen } = input;
  if (ctx === null || rules === null || seen.has(TUTORIAL_SKIPPED)) {
    return { nextShowing: null, confirmedMoment: null, newlyCompleted: [] };
  }
  const newlyCompleted = completedOnContext(ctx, showing, seen);
  if (showing !== null && newlyCompleted.includes(showing) && !("toldOnMap" in OPENING[showing])) {
    return { nextShowing: null, confirmedMoment: showing, newlyCompleted };
  }
  if (confirmed !== null) {
    return { nextShowing: null, confirmedMoment: confirmed, newlyCompleted };
  }
  const nextShowing = activeOpeningMoment(ctx, rules, new Set([...seen, ...newlyCompleted]));
  const isInterrupted = nextShowing !== null && comesFirst(nextShowing, ctx);
  const stillShows =
    showing !== null && !isClosed(showing, ctx, seen) && OPENING[showing].showsWhen(ctx) && isReady(showing, rules);
  if (stillShows && !isInterrupted) return { nextShowing: showing, confirmedMoment: null, newlyCompleted };
  return { nextShowing, confirmedMoment: null, newlyCompleted };
}

export function accountProgress(
  owner: string | null,
  store: {
    owner: string | null;
    status: "signed-out" | "loading" | "ready" | "error";
    reached: ReadonlySet<string>;
    seen: ReadonlySet<string>;
    onDevice: boolean;
  },
): { reached: ReadonlySet<string>; seen: ReadonlySet<string>; known: boolean; ownsParts: boolean } {
  const normalizedOwner = owner || null;
  const mine = (store.owner || null) === normalizedOwner;
  return {
    reached: mine ? store.reached : new Set(),
    seen: mine ? store.seen : new Set(),
    known: normalizedOwner === null || (mine && store.status === "ready"),
    ownsParts: normalizedOwner === null || (mine && (store.status === "ready" || store.onDevice)),
  };
}

export const siteAlertOfferDue = (
  opened: ReadonlySet<Milestone>,
  seen: ReadonlySet<string>,
  known: boolean,
  offer: string,
): boolean => known && opened.has("deep") && !seen.has(offer);

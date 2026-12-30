import { expect, it } from "vitest";
import { isSeasonZeroPlayer } from "@/shell/season-tab/archive/archive";

import { OPENING_MOMENTS, type OpeningContext, type OpeningMoment } from "./opening";
import { OPENING_RULES } from "./opening-fixtures";
import {
  accountProgress,
  activeOpeningMoment,
  openedMoments,
  openedParts,
  reachedOnContext,
  siteAlertOfferDue,
  stepTutorialMachine,
  TUTORIAL_SKIPPED,
} from "./opening-state";

const EMPTY_OPENING_CONTEXT: OpeningContext = {
  hasRealm: false,
  hasBarracks: false,
  troopsAtHome: 0,
  deployedArmies: 0,
  hasFoundEnemy: false,
  enemyStands: false,
  hasWonFight: false,
  hasOpenOathPick: false,
  hasSwornOath: false,
  hasEssence: false,
  canResearch: false,
  hasResearched: false,
  questRunning: false,
  questProgressed: false,
  dailyQuestClaimable: false,
  dailyQuestClaimed: false,
  hasWellLore: false,
  hasShrineLore: false,
  isCity: false,
  besideSurfaceSpire: false,
  inVeil: false,
  hasBeatenBoss: false,
  inEthereal: false,
  inDeep: false,
  dayEndingSoon: false,
  wheatNeed: null,
  fragmentsSold: false,
  outOfStamina: false,
  hasRelic: false,
  canFillRelics: false,
  openedToday: false,
  openedResearch: false,
  openedSeason: false,
  openedShop: false,
  openedArmy: false,
  isSeasonZeroVeteran: false,
};

it("reaches moments whose live context holds, in priority order", () => {
  expect(
    reachedOnContext({
      ...EMPTY_OPENING_CONTEXT,
      inVeil: true,
      inEthereal: true,
      isCity: true,
      hasRelic: true,
      fragmentsSold: true,
      outOfStamina: true,
      hasOpenOathPick: true,
    }),
  ).toEqual(["oath", "spire", "shop", "relic", "city"]);
});

it("asks for Wheat before a lit tile, after an enemy that stands, and again once it is gone", () => {
  const exploring = { ...EMPTY_OPENING_CONTEXT, hasRealm: true, hasBarracks: true, deployedArmies: 1 };
  const shown = (ctx: Partial<OpeningContext>, seen: string[] = []) =>
    activeOpeningMoment({ ...exploring, ...ctx }, OPENING_RULES, new Set(seen));
  expect(shown({})).toBe("explore");
  expect(shown({ wheatNeed: "low" })).toBe("wheat");
  expect(shown({ wheatNeed: "low", hasFoundEnemy: true, enemyStands: true })).toBe("attack");
  expect(shown({ wheatNeed: "low" }, ["wheat-low"])).toBe("explore");
  expect(shown({ wheatNeed: "out" }, ["wheat-low"])).toBe("wheat");
  expect(shown({ wheatNeed: "out" }, ["wheat"])).toBeNull();
});

it("reaches no moment without a realm context and records lores and deep independently", () => {
  expect(reachedOnContext(null)).toEqual([]);
  expect(reachedOnContext(EMPTY_OPENING_CONTEXT)).toEqual([]);
  expect(reachedOnContext({ ...EMPTY_OPENING_CONTEXT, hasBarracks: true, inDeep: true })).toEqual(["barracks", "deep"]);
  expect(reachedOnContext({ ...EMPTY_OPENING_CONTEXT, hasWellLore: true, hasShrineLore: true })).toEqual([
    "well-lore",
    "shrine-lore",
  ]);
});

it("keeps a moment the account reached before although its state has passed, and drops unknown keys", () => {
  const opened = openedMoments(new Set(["essence", "not-a-moment"]), ["barracks"]);
  expect([...opened].sort()).toEqual(["barracks", "essence"]);
});

it("shows each contextual lesson only while its context holds and hides it automatically once completed", () => {
  const freshRealm = { ...EMPTY_OPENING_CONTEXT, hasRealm: true };
  expect(activeOpeningMoment(freshRealm, OPENING_RULES, new Set())).toBe("barracks");

  const afterBarracks = { ...freshRealm, hasBarracks: true, troopsAtHome: 2_000 };
  expect(activeOpeningMoment(afterBarracks, OPENING_RULES, new Set())).toBe("deploy");

  const afterDeploy = { ...afterBarracks, deployedArmies: 1 };
  expect(activeOpeningMoment(afterDeploy, OPENING_RULES, new Set())).toBe("explore");

  const afterExplore = { ...afterDeploy, hasFoundEnemy: true };
  expect(activeOpeningMoment(afterExplore, OPENING_RULES, new Set())).toBeNull();
});

it("reaches the Deep without blocking the next lesson", () => {
  const deepRace: OpeningContext = {
    ...EMPTY_OPENING_CONTEXT,
    hasRealm: true,
    hasBarracks: false,
    deployedArmies: 1,
    hasFoundEnemy: true,
    inDeep: true,
    inEthereal: true,
    hasWellLore: true,
    hasShrineLore: true,
  };
  expect(activeOpeningMoment(deepRace, OPENING_RULES, new Set())).toBe("well-lore");
  expect(reachedOnContext(deepRace)).not.toContain("essence");
});

it("keeps the Surface crossing on the map while other lessons continue", () => {
  const exploring = { ...EMPTY_OPENING_CONTEXT, hasRealm: true, hasBarracks: true, deployedArmies: 1 };
  const step = (ctx: OpeningContext, showing: OpeningMoment | null, seen: readonly string[] = []) =>
    stepTutorialMachine({ showing, confirmed: null, ctx, rules: OPENING_RULES, seen: new Set(seen) }).nextShowing;
  const beside = { ...exploring, besideSurfaceSpire: true };
  expect(step(exploring, null)).toBe("explore");
  expect(step(beside, "explore")).toBe("explore");
  expect(step({ ...beside, hasFoundEnemy: true, enemyStands: true }, null)).toBe("attack");
  expect(step(exploring, "spire")).toBe("explore");
  expect(step(beside, "explore", ["spire"])).toBe("explore");
  const inVeil = { ...beside, inVeil: true, hasWellLore: true, canResearch: true, dailyQuestClaimable: true };
  for (const reminder of ["well-lore", "essence", "daily-quest"] as const) {
    expect(step({ ...inVeil, inVeil: false }, reminder)).toBe(reminder);
    expect(step(inVeil, reminder)).toBe("spire");
    expect(step(inVeil, reminder, ["spire"])).toBe(reminder);
  }
});

it("does not show the Veil spire lesson when the army is in Hollow at the Hollow Spire", () => {
  const inHollow: OpeningContext = {
    ...EMPTY_OPENING_CONTEXT,
    hasRealm: true,
    hasBarracks: false,
    deployedArmies: 1,
    hasFoundEnemy: true,
    inVeil: false,
    inEthereal: true,
    inDeep: false,
  };
  expect(reachedOnContext(inHollow)).not.toContain("spire");
  expect(activeOpeningMoment(inHollow, OPENING_RULES, new Set())).toBeNull();
  expect(activeOpeningMoment({ ...inHollow, inVeil: true }, OPENING_RULES, new Set())).toBe("spire");
});

it("puts core onboarding (barracks, deploy, explore) ahead of late-game contextual lessons", () => {
  const ctx = {
    ...EMPTY_OPENING_CONTEXT,
    hasRealm: true,
    hasOpenOathPick: true,
    dailyQuestClaimable: true,
  };
  expect(activeOpeningMoment(ctx, OPENING_RULES, new Set())).toBe("barracks");
  expect(activeOpeningMoment(ctx, OPENING_RULES, new Set(["barracks"]))).toBe("oath");
  expect(activeOpeningMoment(ctx, OPENING_RULES, new Set(["barracks", "oath"]))).toBe("daily-quest");
});

it("hides shop on testnet when fragments are not sold", () => {
  const testnetLowStamina = {
    ...EMPTY_OPENING_CONTEXT,
    hasRealm: true,
    hasBarracks: true,
    deployedArmies: 1,
    hasFoundEnemy: true,
    fragmentsSold: false,
    outOfStamina: true,
  };
  expect(activeOpeningMoment(testnetLowStamina, OPENING_RULES, new Set())).toBeNull();
  expect(activeOpeningMoment({ ...testnetLowStamina, fragmentsSold: true }, OPENING_RULES, new Set())).toBe("shop");
});

it("keeps the first steps near home for an army on the Surface, never for one gone below or into the Deep", () => {
  const deployed = { ...EMPTY_OPENING_CONTEXT, hasRealm: true, hasBarracks: true, deployedArmies: 1 };
  const found = { ...deployed, hasFoundEnemy: true, enemyStands: true };
  expect(activeOpeningMoment(deployed, OPENING_RULES, new Set())).toBe("explore");
  expect(activeOpeningMoment(found, OPENING_RULES, new Set())).toBe("attack");
  for (const below of [{ inDeep: true }, { inEthereal: true }]) {
    expect(activeOpeningMoment({ ...deployed, ...below }, OPENING_RULES, new Set())).not.toBe("explore");
    expect(activeOpeningMoment({ ...found, ...below }, OPENING_RULES, new Set())).not.toBe("attack");
  }
});

it("holds own-Aspect lessons while HomeAspect is not yet synced, never defaulting to another Aspect", () => {
  const inDeep = { ...EMPTY_OPENING_CONTEXT, hasRealm: true, hasBarracks: true, inDeep: true };
  expect(activeOpeningMoment(inDeep, { ...OPENING_RULES, ownAspect: undefined }, new Set())).toBeNull();
  const freshRealm = { ...EMPTY_OPENING_CONTEXT, hasRealm: true };
  expect(activeOpeningMoment(freshRealm, { ...OPENING_RULES, ownAspect: undefined }, new Set())).toBe("barracks");
});

it("identifies Season 0 veterans directly from the Season 0 archive regardless of zero padding", () => {
  expect(isSeasonZeroPlayer("0x45d6bd2bb5415e3fca5edd5dc00035510d165af218a92ed4cc44e58126d48d7")).toBe(true);
  expect(isSeasonZeroPlayer("0x045d6bd2bb5415e3fca5edd5dc00035510d165af218a92ed4cc44e58126d48d7")).toBe(true);
  expect(isSeasonZeroPlayer("0xdeadbeef")).toBe(false);
  expect(isSeasonZeroPlayer(null)).toBe(false);
});

it("auto-skips early basics for Season 0 veterans and welcomes them once", () => {
  const veteran = { ...EMPTY_OPENING_CONTEXT, hasRealm: true, isSeasonZeroVeteran: true };
  expect(activeOpeningMoment(veteran, OPENING_RULES, new Set())).toBe("season0-welcome");
  expect(activeOpeningMoment(veteran, OPENING_RULES, new Set(["season0-welcome"]))).toBeNull();
  expect(
    stepTutorialMachine({
      showing: "barracks",
      confirmed: null,
      ctx: veteran,
      rules: OPENING_RULES,
      seen: new Set(["season0-welcome"]),
    }).nextShowing,
  ).toBeNull();
});

it("shows no lesson again once the tutorial is skipped, whatever the realm's state", () => {
  const skipped = new Set([TUTORIAL_SKIPPED]);
  for (const moment of OPENING_MOMENTS) {
    expect(activeOpeningMoment(LIFECYCLE_CASES[moment].due, OPENING_RULES, skipped), moment).toBeNull();
  }
});

it("reads only the current account's progress, and calls it known only once its service has answered", () => {
  const progress = (owner: string | null, status: "signed-out" | "loading" | "ready" | "error", onDevice = false) => ({
    owner,
    status,
    reached: new Set(["essence"]),
    seen: new Set(["barracks"]),
    onDevice,
  });
  expect(accountProgress("a", progress("a", "loading")).known).toBe(false);
  expect(accountProgress("a", progress("a", "error")).known).toBe(false);
  expect(accountProgress("a", progress("a", "ready"))).toMatchObject({ known: true, seen: new Set(["barracks"]) });
  expect(accountProgress("b", progress("a", "ready"))).toEqual({
    reached: new Set(),
    seen: new Set(),
    known: false,
    ownsParts: false,
  });
  expect(accountProgress("a", progress("a", "loading")).ownsParts).toBe(false);
  expect(accountProgress("a", progress("a", "error")).ownsParts).toBe(false);
  expect(accountProgress("a", progress("a", "loading", true)).ownsParts).toBe(true);
  expect(accountProgress("a", progress("a", "ready")).ownsParts).toBe(true);
  expect(accountProgress(null, progress(null, "signed-out")).known).toBe(true);
});

it("makes the site alert's offer once the Deep is entered, until it is answered, whatever lines are told", () => {
  const entered = openedMoments(new Set(), ["deep"]);
  expect(siteAlertOfferDue(entered, new Set(), true, "site-alert")).toBe(true);
  expect(siteAlertOfferDue(entered, new Set(["barracks"]), true, "site-alert")).toBe(true);
  expect(siteAlertOfferDue(entered, new Set(), false, "site-alert")).toBe(false);
  expect(siteAlertOfferDue(entered, new Set(["site-alert"]), true, "site-alert")).toBe(false);
  expect(siteAlertOfferDue(openedMoments(new Set(), ["barracks"]), new Set(), true, "site-alert")).toBe(false);
});

const LIFECYCLE_CASES: Record<OpeningMoment, { due: OpeningContext; completed?: OpeningContext }> = {
  "season0-welcome": {
    due: { ...EMPTY_OPENING_CONTEXT, hasRealm: true, isSeasonZeroVeteran: true },
    completed: { ...EMPTY_OPENING_CONTEXT, hasRealm: true, isSeasonZeroVeteran: true, openedSeason: true },
  },
  barracks: {
    due: { ...EMPTY_OPENING_CONTEXT, hasRealm: true },
    completed: { ...EMPTY_OPENING_CONTEXT, hasRealm: true, hasBarracks: true },
  },
  deploy: {
    due: { ...EMPTY_OPENING_CONTEXT, hasRealm: true, hasBarracks: true, troopsAtHome: 2_000 },
    completed: { ...EMPTY_OPENING_CONTEXT, hasRealm: true, hasBarracks: true, troopsAtHome: 1_000, deployedArmies: 1 },
  },
  explore: {
    due: { ...EMPTY_OPENING_CONTEXT, hasRealm: true, hasBarracks: true, deployedArmies: 1, hasFoundEnemy: false },
    completed: { ...EMPTY_OPENING_CONTEXT, hasRealm: true, hasBarracks: true, deployedArmies: 1, hasFoundEnemy: true },
  },
  attack: {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      enemyStands: true,
    },
    completed: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      hasWonFight: true,
    },
  },
  wheat: { due: { ...EMPTY_OPENING_CONTEXT, hasRealm: true, hasBarracks: true, wheatNeed: "out" } },
  oath: {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      hasOpenOathPick: true,
    },
    completed: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      hasOpenOathPick: false,
      hasSwornOath: true,
    },
  },
  "daily-quest": {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      dailyQuestClaimable: true,
    },
    completed: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      dailyQuestClaimed: true,
    },
  },
  essence: {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      hasEssence: true,
      canResearch: true,
    },
    completed: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      hasEssence: true,
      canResearch: true,
      hasResearched: true,
    },
  },
  "day-end": {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      dayEndingSoon: true,
    },
    completed: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      dayEndingSoon: true,
      openedToday: true,
    },
  },
  quest: {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      questRunning: true,
    },
    completed: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      questRunning: true,
      questProgressed: true,
    },
  },
  spire: {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      inVeil: true,
      inEthereal: true,
    },
    completed: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      inVeil: true,
      inEthereal: true,
      hasBeatenBoss: true,
    },
  },
  shop: {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      fragmentsSold: true,
      outOfStamina: true,
    },
    completed: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      fragmentsSold: true,
      outOfStamina: true,
      openedShop: true,
    },
  },
  relic: {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      hasRelic: true,
    },
    completed: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      hasRelic: true,
      openedArmy: true,
    },
  },
  "well-lore": {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      hasWellLore: true,
    },
  },
  "shrine-lore": {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      hasShrineLore: true,
    },
  },
  city: {
    due: {
      ...EMPTY_OPENING_CONTEXT,
      hasRealm: true,
      hasBarracks: true,
      deployedArmies: 1,
      hasFoundEnemy: true,
      isCity: true,
    },
  },
};

it("runs every lesson through due -> showing -> completed or dismissed -> never again", () => {
  for (const moment of OPENING_MOMENTS) {
    const scenario = LIFECYCLE_CASES[moment];
    const shown = stepTutorialMachine({
      showing: null,
      confirmed: null,
      ctx: scenario.due,
      rules: OPENING_RULES,
      seen: new Set(),
    });
    expect(shown.nextShowing, `${moment} should become showing`).toBe(moment);
    expect(shown.confirmedMoment).toBeNull();

    const persisted = new Set<string>(shown.newlyCompleted);
    if (scenario.completed) {
      const finished = stepTutorialMachine({
        showing: moment,
        confirmed: null,
        ctx: scenario.completed,
        rules: OPENING_RULES,
        seen: persisted,
      });
      expect(finished.confirmedMoment, `${moment} on completion`).toBe(moment);
      expect(finished.nextShowing).not.toBe(moment);
      expect(finished.newlyCompleted).toContain(moment);
      for (const done of finished.newlyCompleted) persisted.add(done);
    } else {
      persisted.add(moment);
    }

    const afterDone = stepTutorialMachine({
      showing: null,
      confirmed: null,
      ctx: scenario.due,
      rules: OPENING_RULES,
      seen: persisted,
    });
    expect(afterDone.nextShowing, `${moment} must not return once completed or dismissed`).not.toBe(moment);
    expect(afterDone.confirmedMoment).toBeNull();
  }
});

it("completes the Research lesson as Research opens, since the full page covers the dock", () => {
  const due = LIFECYCLE_CASES.essence.due;
  const opened = stepTutorialMachine({
    showing: "essence",
    confirmed: null,
    ctx: { ...due, openedResearch: true },
    rules: OPENING_RULES,
    seen: new Set(),
  });
  expect(opened.confirmedMoment).toBe("essence");
  expect(opened.newlyCompleted).toContain("essence");

  const openedBeforeItShowed = stepTutorialMachine({
    showing: null,
    confirmed: null,
    ctx: { ...due, openedResearch: true },
    rules: OPENING_RULES,
    seen: new Set(),
  });
  expect(openedBeforeItShowed.nextShowing).toBe("essence");
  expect(openedBeforeItShowed.newlyCompleted).not.toContain("essence");
});

it("silently completes actions done before their lesson showed without flashing a confirmation banner", () => {
  const alreadyDeployed: OpeningContext = {
    ...EMPTY_OPENING_CONTEXT,
    hasRealm: true,
    hasBarracks: true,
    deployedArmies: 1,
    hasFoundEnemy: false,
  };
  const silent = stepTutorialMachine({
    showing: null,
    confirmed: null,
    ctx: alreadyDeployed,
    rules: OPENING_RULES,
    seen: new Set(),
  });
  expect(silent.confirmedMoment).toBeNull();
  expect(silent.newlyCompleted).toEqual(["barracks", "deploy"]);
  expect(silent.nextShowing).toBe("explore");
});

it("clears showing and confirmed immediately once tutorial is skipped", () => {
  const skipped = stepTutorialMachine({
    showing: "explore",
    confirmed: "barracks",
    ctx: LIFECYCLE_CASES.explore.due,
    rules: OPENING_RULES,
    seen: new Set([TUTORIAL_SKIPPED]),
  });
  expect(skipped).toEqual({ nextShowing: null, confirmedMoment: null, newlyCompleted: [] });
});

it("unlocks Research HUD parts on first Essence but holds the Research lesson until a node can actually be learned", () => {
  const lowEssence: OpeningContext = {
    ...EMPTY_OPENING_CONTEXT,
    hasRealm: true,
    hasBarracks: true,
    deployedArmies: 1,
    hasFoundEnemy: true,
    hasEssence: true,
    canResearch: false,
  };
  expect(reachedOnContext(lowEssence)).toContain("essence");
  expect(activeOpeningMoment(lowEssence, OPENING_RULES, new Set())).toBeNull();
  expect(activeOpeningMoment({ ...lowEssence, canResearch: true }, OPENING_RULES, new Set())).toBe("essence");
});

it("asks for a deploy as soon as the Barracks has trained its first troops, and not before", () => {
  const atHome = (troopsAtHome: number): OpeningContext => ({
    ...EMPTY_OPENING_CONTEXT,
    hasRealm: true,
    hasBarracks: true,
    troopsAtHome,
  });
  expect(activeOpeningMoment(atHome(0), OPENING_RULES, new Set(["barracks"]))).toBeNull();
  expect(activeOpeningMoment(atHome(1), OPENING_RULES, new Set(["barracks"]))).toBe("deploy");
  expect(activeOpeningMoment(atHome(27), OPENING_RULES, new Set(["barracks"]))).toBe("deploy");
});

it("teaches the first fight before today's quest, and today's quest once it is won", () => {
  const found: OpeningContext = { ...LIFECYCLE_CASES.attack.due, questRunning: true };
  const seen = new Set(["barracks", "deploy", "explore"]);
  expect(activeOpeningMoment(found, OPENING_RULES, seen)).toBe("attack");
  expect(activeOpeningMoment({ ...found, deployedArmies: 0 }, OPENING_RULES, seen)).toBe("quest");
  const won: OpeningContext = { ...found, enemyStands: false, hasWonFight: true };
  expect(activeOpeningMoment(won, OPENING_RULES, seen)).toBe("quest");

  const progressed = stepTutorialMachine({
    showing: "quest",
    confirmed: null,
    ctx: { ...won, questProgressed: true },
    rules: OPENING_RULES,
    seen,
  });
  expect(progressed.confirmedMoment).toBe("quest");
});

it("completes oath on discard while never flashing false completion on day-end rollovers", () => {
  const discardedOath = stepTutorialMachine({
    showing: "oath",
    confirmed: null,
    ctx: { ...EMPTY_OPENING_CONTEXT, hasRealm: true, hasOpenOathPick: false, hasSwornOath: false },
    rules: OPENING_RULES,
    seen: new Set(),
  });
  expect(discardedOath.confirmedMoment).toBe("oath");
  expect(discardedOath.newlyCompleted).toContain("oath");

  const dayEndRollover = stepTutorialMachine({
    showing: "day-end",
    confirmed: null,
    ctx: { ...EMPTY_OPENING_CONTEXT, hasRealm: true, dayEndingSoon: false, openedToday: false },
    rules: OPENING_RULES,
    seen: new Set(),
  });
  expect(dayEndRollover.confirmedMoment).toBeNull();
  expect(dayEndRollover.newlyCompleted).not.toContain("day-end");
});

it("opens every part once the tutorial is skipped, and only the reached ones before", () => {
  expect(openedParts(new Set(["essence"]), new Set(), ["barracks"])).toEqual(new Set(["essence", "barracks"]));
  expect(openedParts(new Set(), new Set([TUTORIAL_SKIPPED]), [])).toBe("all");
});

it("shows the relic lesson when the player can use Fill Relics before finding a relic", () => {
  const withoutFill: OpeningContext = {
    ...EMPTY_OPENING_CONTEXT,
    hasRealm: true,
    hasBarracks: true,
    deployedArmies: 1,
    hasFoundEnemy: true,
    hasRelic: false,
    canFillRelics: false,
  };
  expect(reachedOnContext(withoutFill)).not.toContain("relic");

  const withFill: OpeningContext = { ...withoutFill, canFillRelics: true };
  const reached = reachedOnContext(withFill);
  expect(reached).toContain("relic");
  expect(activeOpeningMoment(withFill, OPENING_RULES, new Set())).toBe("relic");

  const openedArmy = stepTutorialMachine({
    showing: "relic",
    confirmed: null,
    ctx: { ...withFill, openedArmy: true },
    rules: OPENING_RULES,
    seen: new Set(),
  });
  expect(openedArmy.confirmedMoment).toBe("relic");
  expect(openedArmy.newlyCompleted).toContain("relic");
});

import { TroopType, type AspectId } from "@bibliothecadao/types";
import { troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon";
import { words, type OpeningRules, type WheatNeed } from "@/ui/design-system/kit/words";

export interface OpeningContext {
  readonly hasRealm: boolean;
  readonly hasBarracks: boolean;
  readonly troopsAtHome: number;
  readonly deployedArmies: number;
  readonly hasFoundEnemy: boolean;
  readonly enemyStands: boolean;
  readonly hasWonFight: boolean;
  readonly hasOpenOathPick: boolean;
  readonly hasSwornOath: boolean;
  readonly hasEssence: boolean;
  readonly canResearch: boolean;
  readonly hasResearched: boolean;
  readonly questRunning: boolean;
  readonly questProgressed: boolean;
  readonly dailyQuestClaimable: boolean;
  readonly dailyQuestClaimed: boolean;
  readonly hasWellLore: boolean;
  readonly hasShrineLore: boolean;
  readonly isCity: boolean;
  readonly besideSurfaceSpire: boolean;
  readonly inVeil: boolean;
  readonly hasBeatenBoss: boolean;
  readonly inEthereal: boolean;
  readonly inDeep: boolean;
  readonly dayEndingSoon: boolean;
  readonly wheatNeed: WheatNeed["level"] | null;
  readonly fragmentsSold: boolean;
  readonly outOfStamina: boolean;
  readonly hasRelic: boolean;
  readonly canFillRelics: boolean;
  readonly openedToday: boolean;
  readonly openedResearch: boolean;
  readonly openedSeason: boolean;
  readonly openedShop: boolean;
  readonly openedArmy: boolean;
  readonly isSeasonZeroVeteran: boolean;
}

type OpeningTeacher = AspectId | "own";

interface OpeningEntry {
  readonly icon: IconMeaning;
  readonly picture?: IconMeaning;
  readonly teacher: OpeningTeacher;
  readonly parts: readonly string[];
  readonly doneOn?: "realm" | "map";
  readonly asks?: { readonly sheet: string; readonly line: (rules: OpeningRules) => string };
  readonly firstWin?: true;
  readonly reachedWhen: (ctx: OpeningContext) => boolean;
  readonly showsWhen: (ctx: OpeningContext) => boolean;
  readonly completesWhen?: (ctx: OpeningContext) => boolean;
  readonly completesWhileShowing?: (ctx: OpeningContext) => boolean;
  readonly readyWhen?: (rules: OpeningRules) => boolean;
  readonly actsWhen?: (rules: OpeningRules) => boolean;
  readonly comesFirstWhen?: (ctx: OpeningContext) => boolean;
  readonly closesAs?: (ctx: OpeningContext) => string;
}

export const canWin = (fight: { attacks: number | null } | undefined): boolean => typeof fight?.attacks === "number";

const hasGoneBelow = (ctx: OpeningContext): boolean => ctx.inEthereal || ctx.inDeep;

export const OPENING = {
  "season0-welcome": {
    icon: "hyperstructure",
    teacher: "own",
    parts: [],
    reachedWhen: (ctx) => ctx.hasRealm && ctx.isSeasonZeroVeteran,
    showsWhen: (ctx) => ctx.hasRealm && ctx.isSeasonZeroVeteran,
    completesWhileShowing: (ctx) => ctx.openedSeason,
    readyWhen: (rules) => rules.ownAspect !== undefined,
  },
  barracks: {
    icon: "barracks",
    teacher: 2,
    parts: ["building-list"],
    doneOn: "realm",
    asks: {
      get sheet() {
        return words.build;
      },
      get line() {
        return words.opening.inSheet.barracks;
      },
    },
    firstWin: true,
    reachedWhen: (ctx) => ctx.hasBarracks,
    showsWhen: (ctx) => ctx.hasRealm && !ctx.hasBarracks && !ctx.inDeep && !ctx.inEthereal,
    completesWhen: (ctx) => ctx.hasBarracks,
  },
  deploy: {
    icon: troopTypeMeaning(TroopType.Knight),
    teacher: 1,
    parts: [],
    doneOn: "map",
    asks: {
      get sheet() {
        return words.deployWord;
      },
      get line() {
        return words.opening.inSheet.deploy;
      },
    },
    firstWin: true,
    reachedWhen: (ctx) => ctx.deployedArmies > 0,
    showsWhen: (ctx) => ctx.hasRealm && ctx.hasBarracks && ctx.troopsAtHome > 0 && ctx.deployedArmies === 0,
    completesWhen: (ctx) => ctx.deployedArmies > 0,
  },
  explore: {
    icon: "explore",
    teacher: 4,
    parts: [],
    doneOn: "map",
    firstWin: true,
    reachedWhen: (ctx) => ctx.hasFoundEnemy,
    showsWhen: (ctx) => ctx.deployedArmies > 0 && !hasGoneBelow(ctx) && !ctx.hasFoundEnemy && ctx.wheatNeed !== "out",
    completesWhen: (ctx) => ctx.hasFoundEnemy,
  },
  attack: {
    icon: "attack",
    teacher: 1,
    parts: [],
    doneOn: "map",
    firstWin: true,
    reachedWhen: (ctx) => ctx.hasWonFight,
    showsWhen: (ctx) => ctx.deployedArmies > 0 && !hasGoneBelow(ctx) && ctx.enemyStands && !ctx.hasWonFight,
    completesWhen: (ctx) => ctx.hasWonFight,
    readyWhen: (rules) => rules.firstFight !== undefined,
    actsWhen: (rules) => canWin(rules.firstFight),
  },
  wheat: {
    icon: "farm",
    picture: "farm",
    teacher: 2,
    parts: [],
    reachedWhen: (ctx) => ctx.wheatNeed !== null,
    showsWhen: (ctx) => ctx.wheatNeed !== null,
    actsWhen: () => false,
    comesFirstWhen: (ctx) => ctx.wheatNeed === "out" || (ctx.wheatNeed === "low" && !ctx.enemyStands),
    closesAs: (ctx) => (ctx.wheatNeed === "low" ? "wheat-low" : "wheat"),
  },
  oath: {
    icon: "shrine",
    teacher: "own",
    parts: [],
    reachedWhen: (ctx) => ctx.hasOpenOathPick || ctx.hasSwornOath,
    showsWhen: (ctx) => ctx.hasOpenOathPick,
    completesWhen: (ctx) => ctx.hasSwornOath,
    completesWhileShowing: (ctx) => !ctx.hasOpenOathPick,
    readyWhen: (rules) => rules.ownAspect !== undefined,
  },
  "daily-quest": {
    icon: "crown",
    teacher: 1,
    parts: [],
    reachedWhen: (ctx) => ctx.dailyQuestClaimable || ctx.dailyQuestClaimed,
    showsWhen: (ctx) => ctx.dailyQuestClaimable,
    completesWhen: (ctx) => ctx.dailyQuestClaimed,
  },
  essence: {
    icon: "essence",
    teacher: 2,
    parts: ["essence-store", "research", "today"],
    reachedWhen: (ctx) => ctx.hasEssence,
    showsWhen: (ctx) => ctx.canResearch && !ctx.hasResearched,
    completesWhen: (ctx) => ctx.hasResearched,
    completesWhileShowing: (ctx) => ctx.openedResearch,
  },
  "day-end": {
    icon: "realm",
    teacher: "own",
    parts: [],
    reachedWhen: (ctx) => ctx.hasRealm && ctx.dayEndingSoon,
    showsWhen: (ctx) => ctx.hasRealm && ctx.dayEndingSoon,
    completesWhileShowing: (ctx) => ctx.openedToday,
    readyWhen: (rules) => rules.ownAspect !== undefined,
  },
  quest: {
    icon: "crown",
    teacher: 1,
    parts: [],
    reachedWhen: (ctx) => ctx.questRunning,
    showsWhen: (ctx) => ctx.hasFoundEnemy && ctx.questRunning && !ctx.questProgressed,
    completesWhen: (ctx) => ctx.questProgressed || ctx.dailyQuestClaimable || ctx.dailyQuestClaimed,
  },
  spire: {
    icon: "spire",
    teacher: 4,
    parts: [],
    reachedWhen: (ctx) => ctx.besideSurfaceSpire || ctx.inVeil,
    showsWhen: (ctx) => ctx.inVeil,
    comesFirstWhen: (ctx) => ctx.inVeil,
    completesWhen: (ctx) => ctx.hasBeatenBoss,
    actsWhen: (rules) => canWin(rules.veil?.boss),
  },
  shop: {
    icon: "fragment",
    teacher: 2,
    parts: [],
    reachedWhen: (ctx) => ctx.fragmentsSold && ctx.outOfStamina,
    showsWhen: (ctx) => ctx.fragmentsSold && ctx.outOfStamina,
    completesWhileShowing: (ctx) => ctx.openedShop,
  },
  relic: {
    icon: "relics",
    teacher: 4,
    parts: [],
    reachedWhen: (ctx) => ctx.hasRelic || ctx.canFillRelics,
    showsWhen: (ctx) => ctx.hasRelic || ctx.canFillRelics,
    completesWhileShowing: (ctx) => ctx.openedArmy,
  },
  "well-lore": {
    icon: "well",
    teacher: 4,
    parts: [],
    doneOn: "map",
    reachedWhen: (ctx) => ctx.hasWellLore,
    showsWhen: (ctx) => ctx.hasWellLore,
  },
  "shrine-lore": {
    icon: "shrine",
    teacher: 4,
    parts: ["depth-tabs"],
    doneOn: "map",
    reachedWhen: (ctx) => ctx.hasShrineLore,
    showsWhen: (ctx) => ctx.hasShrineLore,
  },
  city: {
    icon: "scout-lodge",
    teacher: 2,
    parts: [],
    reachedWhen: (ctx) => ctx.isCity,
    showsWhen: (ctx) => ctx.isCity,
  },
} as const satisfies Record<string, OpeningEntry>;

export type OpeningMoment = keyof typeof OPENING;
export type OpeningPart = (typeof OPENING)[OpeningMoment]["parts"][number];

export const OPENING_MOMENTS = Object.keys(OPENING) as OpeningMoment[];

const firstWin = OPENING_MOMENTS.filter((moment) => "firstWin" in OPENING[moment]);

export const firstWinStep = (moment: OpeningMoment) => {
  const index = firstWin.indexOf(moment);
  return index < 0 ? null : { current: index + 1, total: firstWin.length };
};

export const screenOf = (moment: OpeningMoment): "realm" | "map" | undefined => {
  const entry = OPENING[moment];
  return "doneOn" in entry ? entry.doneOn : undefined;
};

export const teacherAspectOf = (moment: OpeningMoment, ownAspect: AspectId | undefined): AspectId | null => {
  const teacher = OPENING[moment].teacher;
  return teacher === "own" ? (ownAspect ?? null) : teacher;
};

export type Milestone = OpeningMoment | "deep";
export type Opened = "all" | ReadonlySet<Milestone>;

export const partShown = (opened: Opened, part: OpeningPart): boolean =>
  opened === "all" ||
  OPENING_MOMENTS.some((moment) => opened.has(moment) && OPENING[moment].parts.some((each) => each === part));

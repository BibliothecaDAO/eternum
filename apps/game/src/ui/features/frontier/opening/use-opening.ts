import { useAsBeforeTheBlow } from "@/hooks/use-as-before-the-blow";
import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { isSeasonZeroPlayer } from "@/shell/season-tab/archive/archive";
import {
  armyAtItsSpire,
  attacksToWin,
  ATTACK_FORECAST_MODELS,
  configManager,
  type ExpeditionRules,
  DAILY_QUEST_MODELS,
  entityHomeNamespace,
  expeditionRealmSite,
  fragmentCommandSold,
  fragmentsSold,
  getBuildingQuantity,
  readDailyQuest,
  RESEARCH_ROWS,
  researchLevel,
  VEIL_DEPTH,
} from "@bibliothecadao/eternum";
import {
  isDeepTile,
  nativeAchievementConstants,
  nativeFragmentConstants,
  nativeResearchConstants as research,
  nativeRuleConstants,
  readVeilBossStanding,
  safeInteger,
  type NativeFactStore,
  type NativeRows,
  VEIL_BOSS_MODELS,
  type VeilBossStanding,
} from "@bibliothecadao/eternum/game-client";
import { catalogAspectId, RealmLevels, RESOURCE_PRECISION_BIGINT, ResourcesIds } from "@bibliothecadao/types";
import { useCallback, useEffect, useMemo, useState } from "react";
import { sameValue, useKept } from "@/hooks/use-kept";

import { useIsStandingPromptOpen, useOpeningOwner } from "@/shell/standing-prompts";
import type { OpeningRules, WheatNeed } from "@/ui/design-system/kit/words";
import { FRONTIER_TROOP_TIER } from "../deploy/frontier-troops";
import { FIRST_BUILD } from "../build/first-build";
import { readWheatNeed } from "../build/wheat-need";
import { dayClock, shownDayClock } from "../hud/day-clock";
import { ARMY_MODELS, type DockArmy, readDockArmies } from "../hud/dock-armies";
import type { HudSurface } from "../hud/frontier-nav";
import { useRacesAspects } from "../aspect/races-aspects";
import { readPickEffectBase } from "../pick-effect-text";
import { buildingRate } from "../production/store-makers";
import { readRealmStores, REALM_STORE_MODELS } from "../realm-stores";
import { readRealmResearchTree, RESEARCH_MODELS } from "../research/research-facts";
import { canResearchNow } from "../research/research-tree";
import { ARMY_RELIC_MODELS, hasArmyRelics, readArmyRelics, relicFillPress } from "../relics/army-relics";
import { ACCOUNT_ITEM_MODELS, readAccountItems } from "../value/shop-items";
import { type Opened, type OpeningContext, type Milestone } from "./opening";
import {
  accountProgress,
  closesAs,
  openedMoments,
  reachedOnContext,
  siteAlertOfferDue,
  openedParts,
  stepTutorialMachine,
  TUTORIAL_SKIPPED,
  type TutorialDisplay,
  type TutorialTransition,
} from "./opening-state";
import { SITE_ALERT_OFFER } from "./use-site-alert-offer";
import {
  clearConfirmedTutorial,
  commitTutorialStep,
  flush,
  reachMoments,
  resumeTutorial,
  seeLine,
  skipTutorial,
  useOpeningStore,
} from "./opening-store";
import { playSound } from "@/audio/sound-cues";

const CONTEXT_MODELS = [
  "RaceGoal",
  "RealmResearch",
  ...ARMY_RELIC_MODELS,
  ...ACCOUNT_ITEM_MODELS,
  "ArmyProgress",
  "HomeAspect",
  "TileOpt",
] as const;
const OPENING_MODELS = [
  ...DAILY_QUEST_MODELS,
  ...CONTEXT_MODELS,
  ...ARMY_MODELS,
  ...REALM_STORE_MODELS,
  ...RESEARCH_MODELS,
  ...ATTACK_FORECAST_MODELS,
  ...VEIL_BOSS_MODELS,
  "ExpeditionSpire",
  "ResourceRule",
  "RingRules",
  "SliceRules",
] as const;
const RETRY_MS = 15_000;
const skipAll = () => void skipTutorial();

export function useOpening(
  rules: ExpeditionRules,
  realm: NativeRows["Structure"] | null,
  openedSurface: HudSurface | null = null,
): {
  opened: Opened;
  line: TutorialDisplay | null;
  dismiss: () => void;
  skipAll: () => void;
  start: (() => void) | undefined;
  resume: (() => void) | undefined;
  offerDue: boolean;
  lessonOwed: boolean;
} {
  const owner = useOpeningOwner();
  const [started, setStarted] = useState(false);
  const start = useCallback(() => setStarted(true), []);
  const isPromptOpen = useIsStandingPromptOpen();
  useEffect(() => {
    const retry = () => void flush();
    const timer = setInterval(retry, RETRY_MS);
    window.addEventListener("online", retry);
    window.addEventListener("focus", retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", retry);
    };
  }, []);

  const races = useRacesAspects();
  const storeState = useOpeningStore((state) => state);
  const progress = accountProgress(owner, storeState);
  const lessonHistory = useMemo(() => {
    if (!storeState.resumed) return progress.seen;
    const history = new Set(progress.seen);
    history.delete(TUTORIAL_SKIPPED);
    return history;
  }, [storeState.resumed, progress.seen]);
  const canEvaluate = Boolean(realm) && progress.known && storeState.loaded;
  const { onState, transition, activeLine, isRead } = useOpeningReading(rules, realm, openedSurface, {
    reached: progress.reached,
    seen: lessonHistory,
    showing: storeState.showing,
    confirmed: storeState.confirmed,
    canEvaluate,
  });
  const key = onState.join();
  useEffect(() => {
    if (realm && races && key.length > 0) void reachMoments(key.split(","));
  }, [realm, races, key]);

  const opened = openedMoments(progress.reached, onState);

  const completedKey = transition.newlyCompleted.join();
  useEffect(() => {
    if (!canEvaluate) return;
    if (completedKey.length > 0) playSound("tutorial.step");
    void commitTutorialStep({
      completed: completedKey.length > 0 ? completedKey.split(",") : [],
      showing: transition.nextShowing,
      confirmed: transition.confirmedMoment,
    });
  }, [canEvaluate, completedKey, transition.nextShowing, transition.confirmedMoment]);

  const parts = useKept<Opened>(
    !realm || races !== true || !progress.ownsParts ? "all" : openedParts(progress.reached, progress.seen, onState),
    sameValue,
  );
  const line = useKept(activeLine, sameValue);
  const lineMoment = line?.moment;
  const lineCloses = line?.closesAs ?? null;
  const lineStatus = line?.status ?? null;
  const dismiss = useCallback(() => {
    if (!lineMoment || lineCloses === null) return;
    if (lineStatus === "completed") clearConfirmedTutorial();
    else void seeLine(lineMoment, lineCloses);
  }, [lineMoment, lineCloses, lineStatus]);

  const visible = !isPromptOpen && openedSurface !== "today";
  return {
    opened: parts,
    line: visible ? line : null,
    resume: visible && canEvaluate && lessonHistory.has(TUTORIAL_SKIPPED) ? resumeTutorial : undefined,
    dismiss,
    skipAll,
    start: started || storeState.resumed ? undefined : start,
    offerDue:
      Boolean(realm) && races === true && siteAlertOfferDue(opened, progress.seen, progress.known, SITE_ALERT_OFFER),
    lessonOwed: !isRead || (line !== null && !isPromptOpen),
  };
}

const firstRingTroops = (store: NativeFactStore, gameId: number, layer: number) =>
  store.get("RingRules", { game_id: gameId, layer, ring: 1 })?.troops;

function readOpeningRules(
  store: NativeFactStore,
  rules: ExpeditionRules,
  realm: NativeRows["Structure"],
  stores: RealmStores,
  now: number,
): OpeningRules | null {
  const slice = store.get("SliceRules", { game_id: realm.game_id });
  const pickBase = readPickEffectBase(store, realm.game_id);
  const hasOutputRules =
    store.get("BoardRules", { game_id: realm.game_id }) !== undefined &&
    store.get("NatureRules", { game_id: realm.game_id }) !== undefined &&
    store.get("ResourceRule", { game_id: realm.game_id, resource_type: ResourcesIds.Knight }) !== undefined;
  if (!slice || !hasOutputRules || pickBase.staminaPerSecond === undefined || pickBase.revealStamina === undefined)
    return null;
  const surfaceTroops = firstRingTroops(store, realm.game_id, 0);
  const veilTroops = firstRingTroops(store, realm.game_id, 1);
  if (surfaceTroops === undefined || veilTroops === undefined) return null;
  const knightsPerSecond = buildingRate(store, realm, ResourcesIds.Knight, now);
  if (knightsPerSecond === undefined) return null;
  const rawAspect = store.get("HomeAspect", { game_id: realm.game_id, home: realm.entity_id })?.aspect;
  const ownAspect = rawAspect !== undefined ? catalogAspectId(rawAspect) : undefined;
  const clock = shownDayClock(rules, now);
  return {
    ownAspect,
    finishHeight: store.get("RaceGoal", { game_id: realm.game_id })?.height,
    knightsPerSecond,
    troopsAtHome: stores.troops.amount ?? 0,
    spireDepthFactor: veilTroops / surfaceTroops,
    questRenownPercent: nativeAchievementConstants.QUEST_RENOWN_PERCENT,
    staminaPerSecond: pickBase.staminaPerSecond,
    staminaRefillFragments: nativeFragmentConstants.ITEM_PRICE_STAMINA_REFILL,
    relicMinutesPerTier: slice.relic_seconds_per_rank / 60,
    scoutExploreStamina: nativeRuleConstants.SCOUT_EXPLORE_STAMINA,
    exploreStamina: pickBase.revealStamina,
    day: clock.day,
    dayLeftSeconds: clock.secondsLeft,
  };
}

type RealmStores = ReturnType<typeof readRealmStores>;

type OpeningInputs = {
  rules: ExpeditionRules;
  realm: NativeRows["Structure"];
  reached: ReadonlySet<string>;
  openedSurface: HudSurface | null;
  now: number;
  sites: RealmSites;
  boss: VeilBossStanding | null;
  armies: DockArmy[];
  stores: RealmStores;
  researchTree: ReturnType<typeof readRealmResearchTree>;
  playerAddress: string | null;
  wheat: WheatNeed | undefined;
};

type OpeningProgress = Pick<Parameters<typeof stepTutorialMachine>[0], "showing" | "confirmed" | "seen"> & {
  reached: ReadonlySet<string>;
  canEvaluate: boolean;
};

type OpeningReading = {
  onState: Milestone[];
  transition: TutorialTransition;
  activeLine: TutorialDisplay | null;
  isRead: boolean;
};

const NO_TRANSITION: TutorialTransition = { nextShowing: null, confirmedMoment: null, newlyCompleted: [] };

function useOpeningReading(
  rules: ExpeditionRules,
  realm: NativeRows["Structure"] | null,
  openedSurface: HudSurface | null,
  progress: OpeningProgress,
): OpeningReading {
  const playerAddress = useAccountStore((state) => state.account?.address ?? null);
  const pickedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const { reached, seen, showing, confirmed, canEvaluate } = progress;
  const select = useCallback(
    (store: NativeFactStore, { defaultTick, blockTimestamp: now }: ChainTick): OpeningReading => {
      if (!realm) return readOpeningStep(null, null, { seen, showing, confirmed, canEvaluate });
      const stores = readRealmStores(store, realm, rules, defaultTick);
      const armies = readDockArmies(store, safeInteger(realm.entity_id), defaultTick);
      const sites = readRealmSites(store, realm, rules, now);
      const boss = readVeilBossStanding(store, realm, now);
      const wheat = readWheatNeed(store, realm, { now, defaultTick });
      const ctx = readOpeningContext(store, {
        rules,
        realm,
        reached,
        openedSurface,
        now,
        sites,
        boss,
        armies,
        stores,
        researchTree: readRealmResearchTree(store, realm, defaultTick),
        playerAddress,
        wheat,
      });
      const lineRules = readOpeningRules(store, rules, realm, stores, now);
      const explorer =
        armies.find((army) => army.explorerId === pickedId) ?? (armies.length === 1 ? armies[0] : undefined);
      const fight = {
        explorer: explorer && { army: explorer.explorerId, picked: explorer.explorerId === pickedId },
        firstFight: ctx.hasWonFight ? undefined : readFirstFight(store, armies, sites.standing, { pickedId, now }),
        wheat,
        veil: readVeilFight(store, realm, armies, { boss, pickedId, now }),
      };
      return readOpeningStep(ctx, lineRules && { ...lineRules, ...fight }, { seen, showing, confirmed, canEvaluate });
    },
    [rules, realm, reached, openedSurface, playerAddress, pickedId, seen, showing, confirmed, canEvaluate],
  );
  return useAsBeforeTheBlow(useTickSelection(OPENING_MODELS, select));
}

function readOpeningStep(
  ctx: OpeningContext | null,
  rules: OpeningRules | null,
  { seen, showing, confirmed, canEvaluate }: Omit<OpeningProgress, "reached">,
): OpeningReading {
  const onState = reachedOnContext(ctx);
  const transition = canEvaluate ? stepTutorialMachine({ showing, confirmed, ctx, rules, seen }) : NO_TRANSITION;
  const isRead = canEvaluate && rules !== null;
  return { onState, transition, activeLine: isRead && ctx ? activeLineOf(transition, ctx, rules) : null, isRead };
}

const activeLineOf = (
  { confirmedMoment, nextShowing }: TutorialTransition,
  ctx: OpeningContext,
  rules: OpeningRules,
): TutorialDisplay | null => {
  const moment = confirmedMoment ?? nextShowing;
  if (moment === null) return null;
  return { moment, rules, status: confirmedMoment === null ? "showing" : "completed", closesAs: closesAs(moment, ctx) };
};

function readOpeningContext(
  store: NativeFactStore,
  {
    rules,
    realm,
    reached,
    openedSurface,
    now,
    sites,
    boss,
    armies,
    stores,
    researchTree,
    playerAddress,
    wheat,
  }: OpeningInputs,
): OpeningContext {
  const home = safeInteger(realm.entity_id);
  const levelOf = (row: number) => researchLevel(store, realm.game_id, home, row) ?? 0;
  const { spacing } = store.require("SettlementRules", { game_id: realm.game_id });
  const travelCost = store.require("SliceRules", { game_id: realm.game_id }).troop_stamina_config
    .stamina_travel_stamina_cost;
  const outOfStamina = armies.some((army) => army.stamina !== undefined && army.stamina.current < travelCost);
  const hasOpenOathPick = armies.some((army) => {
    const progress = store.get("ArmyProgress", { game_id: realm.game_id, explorer_id: army.explorerId });
    return progress !== undefined && progress.oath_pick !== 0;
  });
  const hasSwornOath = armies.some((army) => {
    const progress = store.get("ArmyProgress", { game_id: realm.game_id, explorer_id: army.explorerId });
    return progress !== undefined && progress.oaths !== 0;
  });
  const armyRelics = armies.map((army) => ({
    army,
    relics: readArmyRelics(store, realm.game_id, army.explorerId, now),
  }));
  const hasRelic = armyRelics.some(({ relics }) => hasArmyRelics(relics));
  const canUseItem = fragmentCommandSold(store, realm.game_id, "UseItem");
  const fillRelicsHeld = readAccountItems(store, realm.game_id, BigInt(realm.owner)).FillRelics;
  const canFillRelics = armyRelics.some(
    ({ army, relics }) =>
      relicFillPress(relics, { useItem: canUseItem, shop: false }, army.ethereal, fillRelicsHeld)?.action === "use",
  );
  const besideSurfaceSpire = armies.some(
    (army) => armyAtItsSpire(store, realm.game_id, army.explorerId, now)?.targetDepth === VEIL_DEPTH,
  );
  const inVeil = armies.some((army) => army.ethereal === VEIL_DEPTH);
  const inEthereal = armies.some((army) => army.ethereal !== undefined);
  const deep = store.get("DeepRules", { game_id: realm.game_id });
  const inDeep = Boolean(
    deep &&
    armies.some((army) => {
      const tile = store.entityOccupancy(realm.game_id, army.explorerId);
      return tile !== undefined && isDeepTile(spacing, deep, tile);
    }),
  );
  const questReading = readDailyQuest(store, realm.game_id, home, now)?.reading.known;
  const dailyQuestClaimable = questReading?.state === "done";
  const dailyQuestClaimed = questReading?.state === "collected";
  const hasEssence = (stores?.essence.amount ?? 0) > 0;
  const canResearch = canResearchNow(researchTree?.nodes);
  const clock = dayClock(rules, now);
  const dayEndingSoon = clock.tone === "ember" && clock.secondsLeft !== undefined;

  return {
    hasRealm: true,
    hasBarracks: getBuildingQuantity(home, FIRST_BUILD, store) > 0,
    troopsAtHome: stores?.troops.amount ?? 0,
    deployedArmies: armies.length,
    hasFoundEnemy: reached.has("explore") || sites.standing.length > 0 || sites.hasWon,
    enemyStands: sites.standing.length > 0,
    hasWonFight: reached.has("attack") || sites.hasWon,
    hasOpenOathPick,
    hasSwornOath,
    hasEssence,
    canResearch,
    hasResearched: RESEARCH_ROWS.some((row) => levelOf(row) > 0),
    questRunning: questReading?.state === "running",
    questProgressed: (questReading?.progress ?? 0n) > 0n,
    dailyQuestClaimable,
    dailyQuestClaimed,
    hasWellLore: levelOf(research.LORE_RESEARCH) >= research.LORE_WELLS,
    hasShrineLore: levelOf(research.LORE_RESEARCH) >= research.LORE_SHRINES,
    isCity: realm.base.level >= RealmLevels.City,
    besideSurfaceSpire,
    inVeil,
    hasBeatenBoss: boss?.beaten ?? false,
    inEthereal,
    inDeep,
    dayEndingSoon,
    wheatNeed: wheat?.level ?? null,
    fragmentsSold: fragmentsSold(store, realm.game_id),
    outOfStamina,
    hasRelic,
    canFillRelics,
    openedToday: openedSurface === "today",
    openedResearch: openedSurface === "research",
    openedSeason: openedSurface === "season",
    openedShop: openedSurface === "shop",
    openedArmy: openedSurface === "army",
    isSeasonZeroVeteran: isSeasonZeroPlayer(playerAddress),
  };
}

interface RealmSites {
  standing: NativeRows["ExpeditionSite"][];
  hasWon: boolean;
}

function readRealmSites(
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  rules: ExpeditionRules,
  now: number,
): RealmSites {
  const home = expeditionRealmSite(rules, entityHomeNamespace(realm.entity_id), now);
  if (!home) return { standing: [], hasWon: false };
  const region = { col: Math.floor(home.col / rules.spacing), row: Math.floor(home.row / rules.spacing) };
  const sites = [...store.sitesInRegion(realm.game_id, rules.spacing, region)];
  return {
    standing: sites.filter(({ clear }) => clear === null),
    hasWon: sites.some(({ clear }) => clear?.home_id === realm.entity_id && clear.reward),
  };
}

function readFirstFight(
  store: NativeFactStore,
  armies: readonly DockArmy[],
  standing: RealmSites["standing"],
  { pickedId, now }: { pickedId: unknown; now: number },
): OpeningRules["firstFight"] {
  const picked = armies.filter(({ explorerId }) => explorerId === Number(pickedId));
  const isArmyPicked = picked.length > 0;
  return easiest(
    standing.flatMap(({ game_id, entity_id, col, row }) =>
      (isArmyPicked ? picked : armies).flatMap(({ explorerId }) => {
        const attacks = attacksToWin(store, { game_id, entity_id: explorerId }, { game_id, entity_id }, now);
        return attacks === undefined ? [] : [{ tile: { col, row }, army: explorerId, attacks, isArmyPicked }];
      }),
    ),
  );
}

const easiest = <Fight extends { attacks: number | null }>(fights: readonly Fight[]): Fight | undefined =>
  fights.toSorted((a, b) => (a.attacks ?? Infinity) - (b.attacks ?? Infinity))[0];

function readVeilFight(
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  armies: readonly DockArmy[],
  { boss, pickedId, now }: { boss: VeilBossStanding | null; pickedId: unknown; now: number },
): OpeningRules["veil"] {
  const inVeil = armies.filter(({ ethereal }) => ethereal === VEIL_DEPTH);
  if (inVeil.length === 0) return undefined;
  if (!boss || boss.beaten) return { boss: undefined };
  const picked = inVeil.filter(({ explorerId }) => explorerId === Number(pickedId));
  const { game_id } = realm;
  const target = { game_id, entity_id: boss.siteId };
  const winsWith = (army: DockArmy, armyOf?: bigint) =>
    attacksToWin(store, { game_id, entity_id: army.explorerId }, target, now, { armyOf });
  const fight = easiest(
    (picked.length > 0 ? picked : inVeil).flatMap((army) => {
      const attacks = winsWith(army);
      return attacks === undefined ? [] : [{ army, attacks }];
    }),
  );
  if (!fight) return { boss: undefined };
  if (fight.attacks !== null) return { boss: { attacks: fight.attacks } };
  const { level } = realm.base;
  const largest = BigInt(configManager.getMaxArmySize(level, FRONTIER_TROOP_TIER)) * RESOURCE_PRECISION_BIGINT;
  const needsCastle = level < RealmLevels.Empire && typeof winsWith(fight.army, largest) !== "number";
  return { boss: { attacks: null, needs: needsCastle ? "castle" : "army" } };
}

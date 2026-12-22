import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { isSeasonZeroPlayer } from "@/shell/season-tab/archive/archive";
import {
  type ExpeditionRules,
  baneBroken,
  DAILY_QUEST_MODELS,
  entityHomeNamespace,
  expeditionRealmSite,
  fragmentCommandSold,
  fragmentsSold,
  getBuildingQuantity,
  readDailyQuest,
  RESEARCH_ROWS,
  researchLevel,
} from "@bibliothecadao/eternum";
import {
  isDeepTile,
  nativeFragmentConstants,
  nativeResearchConstants as research,
  nativeRuleConstants,
  safeInteger,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { catalogAspectId, getNeighborHexes, RealmLevels, ResourcesIds } from "@bibliothecadao/types";
import { useCallback, useEffect } from "react";
import { sameValue, useKept } from "@/hooks/use-kept";

import { useOpeningOwner } from "@/shell/standing-prompts";
import type { OpeningRules } from "@/ui/design-system/kit/words";
import { FIRST_BUILD } from "../build/first-build";
import { baneFace } from "../day/bane-face";
import { useQuestDockOpen } from "../day/quest-dock";
import { dayClock } from "../hud/day-clock";
import { ARMY_MODELS, type DockArmy, readDockArmies } from "../hud/dock-armies";
import type { HudSurface } from "../hud/frontier-nav";
import { useAspectBoard } from "../aspect/aspect-page";
import { useRacesAspects } from "../aspect/races-aspects";
import { readPickEffectBase } from "../pick-effect-text";
import { buildingRate } from "../production/store-makers";
import { readRealmStores, REALM_STORE_MODELS } from "../realm-stores";
import { readRealmResearchTree, RESEARCH_MODELS } from "../research/research-facts";
import { canResearchNow } from "../research/research-tree";
import { ARMY_RELIC_MODELS, hasArmyRelics, readArmyRelics, relicFillPress } from "../relics/army-relics";
import { ACCOUNT_ITEM_MODELS, readAccountItems } from "../value/shop-items";
import { type Opened, type OpeningContext, type OpeningMoment } from "./opening";
import {
  accountProgress,
  openedMoments,
  reachedOnContext,
  siteAlertOfferDue,
  openedParts,
  stepTutorialMachine,
  type TutorialDisplay,
  type TutorialTransition,
} from "./opening-state";
import { SITE_ALERT_OFFER } from "./use-site-alert-offer";
import {
  clearConfirmedTutorial,
  commitTutorialStep,
  flush,
  reachMoments,
  seeLine,
  skipTutorial,
  useOpeningStore,
} from "./opening-store";
import { playSound } from "@/audio/sound-cues";

const CONTEXT_MODELS = [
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
  offerDue: boolean;
} {
  const owner = useOpeningOwner();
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
  const canEvaluate = Boolean(realm) && progress.known && storeState.loaded;
  const { onState, transition, activeLine } = useOpeningReading(rules, realm, openedSurface, {
    reached: progress.reached,
    seen: progress.seen,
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
  const lineMoment = line?.moment ?? null;
  const lineStatus = line?.status ?? null;
  const dismiss = useCallback(() => {
    if (lineMoment === null) return;
    if (lineStatus === "completed") clearConfirmedTutorial();
    else void seeLine(lineMoment);
  }, [lineMoment, lineStatus]);

  return {
    opened: parts,
    line,
    dismiss,
    skipAll,
    offerDue:
      Boolean(realm) && races === true && siteAlertOfferDue(opened, progress.seen, progress.known, SITE_ALERT_OFFER),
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
  const tickSeconds = Number(slice.tick_config.armies_tick_in_seconds);
  const rawAspect = store.get("HomeAspect", { game_id: realm.game_id, home: realm.entity_id })?.aspect;
  const ownAspect = rawAspect !== undefined ? catalogAspectId(rawAspect) : undefined;
  const clock = dayClock(rules, now);
  const bane = readDailyQuest(store, realm.game_id, safeInteger(realm.entity_id), now)?.reading.known?.bane;
  return {
    ownAspect,
    knightsPerSecond,
    troopsAtHome: stores.troops.amount ?? 0,
    deepTickSeconds: tickSeconds,
    deepLossPerTick: pickBase.deepLossPerTick,
    spireDepthFactor: veilTroops / surfaceTroops,
    staminaPerSecond: pickBase.staminaPerSecond,
    staminaRefillFragments: nativeFragmentConstants.ITEM_PRICE_STAMINA_REFILL,
    relicMinutesPerTier: slice.relic_seconds_per_rank / 60,
    scoutExploreStamina: nativeRuleConstants.SCOUT_EXPLORE_STAMINA,
    exploreStamina: pickBase.revealStamina,
    dayLeftSeconds: clock.secondsLeft,
    bane: bane ? { name: baneFace(bane, store, realm.game_id).name } : undefined,
  };
}

type RealmStores = ReturnType<typeof readRealmStores>;

type OpeningInputs = {
  rules: ExpeditionRules;
  realm: NativeRows["Structure"];
  reached: ReadonlySet<string>;
  openedSurface: HudSurface | null;
  now: number;
  raceBoard: ReturnType<typeof useAspectBoard>;
  armies: DockArmy[];
  stores: RealmStores;
  researchTree: ReturnType<typeof readRealmResearchTree>;
  playerAddress: string | null;
  questOpen: boolean;
};

type OpeningProgress = Pick<Parameters<typeof stepTutorialMachine>[0], "showing" | "confirmed" | "seen"> & {
  reached: ReadonlySet<string>;
  canEvaluate: boolean;
};

type OpeningReading = { onState: OpeningMoment[]; transition: TutorialTransition; activeLine: TutorialDisplay | null };

const NO_TRANSITION: TutorialTransition = { nextShowing: null, confirmedMoment: null, newlyCompleted: [] };

function useOpeningReading(
  rules: ExpeditionRules,
  realm: NativeRows["Structure"] | null,
  openedSurface: HudSurface | null,
  progress: OpeningProgress,
): OpeningReading {
  const raceBoard = useAspectBoard();
  const playerAddress = useAccountStore((state) => state.account?.address ?? null);
  const questOpen = useQuestDockOpen();
  const { reached, seen, showing, confirmed, canEvaluate } = progress;
  const select = useCallback(
    (store: NativeFactStore, { defaultTick, blockTimestamp: now }: ChainTick): OpeningReading => {
      if (!realm) return readOpeningStep(null, null, { seen, showing, confirmed, canEvaluate });
      const stores = readRealmStores(store, realm, rules, defaultTick);
      const ctx = readOpeningContext(store, {
        rules,
        realm,
        reached,
        openedSurface,
        now,
        raceBoard,
        armies: readDockArmies(store, safeInteger(realm.entity_id), defaultTick),
        stores,
        researchTree: readRealmResearchTree(store, realm, defaultTick),
        playerAddress,
        questOpen,
      });
      const lineRules = readOpeningRules(store, rules, realm, stores, now);
      return readOpeningStep(ctx, lineRules, { seen, showing, confirmed, canEvaluate });
    },
    [rules, realm, reached, openedSurface, raceBoard, playerAddress, questOpen, seen, showing, confirmed, canEvaluate],
  );
  return useTickSelection(OPENING_MODELS, select);
}

function readOpeningStep(
  ctx: OpeningContext | null,
  rules: OpeningRules | null,
  { seen, showing, confirmed, canEvaluate }: Omit<OpeningProgress, "reached">,
): OpeningReading {
  const onState = reachedOnContext(ctx);
  const transition = canEvaluate ? stepTutorialMachine({ showing, confirmed, ctx, rules, seen }) : NO_TRANSITION;
  return { onState, transition, activeLine: canEvaluate && rules ? activeLineOf(transition, rules) : null };
}

const activeLineOf = (transition: TutorialTransition, rules: OpeningRules): TutorialDisplay | null => {
  if (transition.confirmedMoment !== null) return { moment: transition.confirmedMoment, rules, status: "completed" };
  if (transition.nextShowing !== null) return { moment: transition.nextShowing, rules, status: "showing" };
  return null;
};

function readOpeningContext(
  store: NativeFactStore,
  {
    rules,
    realm,
    reached,
    openedSurface,
    now,
    raceBoard,
    armies,
    stores,
    researchTree,
    playerAddress,
    questOpen,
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
  const inVeil = armies.some((army) => army.ethereal === 1);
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
  const bane = questReading?.bane;
  const hasBaneQuorum = bane !== undefined && bane !== null && bane.required > 0;
  const hasBrokenBane = hasBaneQuorum && baneBroken(bane, now);
  const hasActiveBane = hasBaneQuorum && !hasBrokenBane;
  const dailyQuestClaimable = questReading?.state === "done" || questReading?.state === "again";
  const dailyQuestClaimed = questReading?.state === "collected";
  const race = raceBoard.known?.race;
  const hyperstructureAdvanced = (race?.standings.find((row) => row.aspect === race.own?.aspect)?.stage ?? 1) > 1;
  const hasEssence = (stores?.essence.amount ?? 0) > 0;
  const canResearch = canResearchNow(researchTree?.nodes);
  const hasExplored = reached.has("explore") || hasExploredBeyondHomeRing(store, realm, rules, now);
  const clock = dayClock(rules, now);
  const dayEndingSoon = clock.tone === "ember" && clock.secondsLeft !== undefined;

  return {
    hasRealm: true,
    hasBarracks: getBuildingQuantity(home, FIRST_BUILD, store) > 0,
    troopsAtHome: stores?.troops.amount ?? 0,
    deployedArmies: armies.length,
    hasExplored,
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
    inVeil,
    inEthereal,
    inDeep,
    hasActiveBane,
    hasBrokenBane,
    dayEndingSoon,
    hyperstructureAdvanced,
    hasAspectRace: race !== undefined,
    fragmentsSold: fragmentsSold(store, realm.game_id),
    outOfStamina,
    hasRelic,
    canFillRelics,
    openedToday: openedSurface === "today",
    openedQuest: questOpen,
    openedResearch: openedSurface === "research",
    openedSeason: openedSurface === "season",
    openedShop: openedSurface === "shop",
    openedArmy: openedSurface === "army",
    isSeasonZeroVeteran: isSeasonZeroPlayer(playerAddress),
  };
}

function hasExploredBeyondHomeRing(
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  rules: ExpeditionRules,
  now: number,
): boolean {
  const spacing = rules.spacing;
  const dailySite = expeditionRealmSite(rules, entityHomeNamespace(realm.entity_id), now);
  const homeTile = dailySite ?? store.entityOccupancy(realm.game_id, realm.entity_id);
  if (!homeTile) return false;
  const homeRegionCol = Math.floor(homeTile.col / spacing);
  const homeRegionRow = Math.floor(homeTile.row / spacing);
  const ring = new Set<string>([
    `${homeTile.col},${homeTile.row}`,
    ...getNeighborHexes(homeTile.col, homeTile.row).map((hex) => `${hex.col},${hex.row}`),
  ]);
  const deep = store.get("DeepRules", { game_id: realm.game_id });
  for (const tile of store.revealedInRegion(realm.game_id, spacing, { col: homeRegionCol, row: homeRegionRow })) {
    if (tile.alt || (deep && isDeepTile(spacing, deep, tile))) continue;
    if (!ring.has(`${tile.col},${tile.row}`)) return true;
  }
  return false;
}

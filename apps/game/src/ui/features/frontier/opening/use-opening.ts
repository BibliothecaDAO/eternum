import { useGame } from "@/hooks/context/game-context";
import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision, useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { isSeasonZeroPlayer } from "@/shell/season-tab/archive/archive";
import {
  type ExpeditionRules,
  DAILY_QUEST_MODELS,
  entityHomeNamespace,
  expeditionRealmSite,
  fragmentCommandSold,
  fragmentsSold,
  getBuildingQuantity,
  readDailyQuest,
  researchTier,
} from "@bibliothecadao/eternum";
import {
  isDeepTile,
  nativeFragmentConstants,
  nativeResearchConstants as research,
  nativeRuleConstants,
  previewRuinGuardBounds,
  safeInteger,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { catalogAspectId, getNeighborHexes, RealmLevels, ResourcesIds } from "@bibliothecadao/types";
import { useCallback, useEffect } from "react";
import { sameValue, useKept } from "@/hooks/use-kept";

import type { OpeningRules } from "@/ui/design-system/kit/words";
import { FIRST_BUILD } from "../build/first-build";
import { baneFace } from "../day/bane-face";
import { useQuestDockOpen } from "../day/quest-dock";
import { dayClock } from "../hud/day-clock";
import { type DockArmy, useDockArmies } from "../hud/dock-armies";
import type { HudSurface } from "../hud/frontier-nav";
import { useAspectBoard } from "../aspect/aspect-page";
import { useRacesAspects } from "../aspect/races-aspects";
import { readPickEffectBase } from "../pick-effect-text";
import { buildingRate } from "../production/store-makers";
import { useRealmStores } from "../realm-stores";
import { useResearchTree } from "../research/research-facts";
import { canResearchNow } from "../research/research-tree";
import { ARMY_RELIC_MODELS, hasArmyRelics, readArmyRelics, relicFillPress } from "../relics/army-relics";
import { ACCOUNT_ITEM_MODELS, readAccountItems } from "../value/shop-items";
import { type Opened, type OpeningContext } from "./opening";
import {
  accountProgress,
  openedMoments,
  reachedOnContext,
  siteAlertOfferDue,
  openedParts,
  stepTutorialMachine,
  type TutorialDisplay,
} from "./opening-state";
import { SITE_ALERT_OFFER } from "./use-site-alert-offer";
import {
  clearConfirmedTutorial,
  commitTutorialStep,
  flush,
  loadOpening,
  reachMoments,
  seeLine,
  skipTutorial,
  useOpeningStore,
} from "./opening-store";
import { playSound } from "@/audio/sound-cues";

const CONTEXT_MODELS = [
  "RealmKnowledge",
  ...ARMY_RELIC_MODELS,
  ...ACCOUNT_ITEM_MODELS,
  "ArmyProgress",
  "HomeAspect",
  "TileOpt",
] as const;
const OPENING_CONTEXT_MODELS = [...DAILY_QUEST_MODELS, ...CONTEXT_MODELS];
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
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) || null : null;
  useEffect(() => {
    if (identity.status === "loading") return;
    void loadOpening(owner);
  }, [identity.status, owner]);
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
  const ctx = useOpeningContext(rules, realm, progress.reached, openedSurface);
  const onState = reachedOnContext(ctx);
  const key = onState.join();
  useEffect(() => {
    if (realm && races && key.length > 0) void reachMoments(key.split(","));
  }, [realm, races, key]);

  const opened = openedMoments(progress.reached, onState);
  const lineRules = useOpeningRules(rules, realm);
  const canEvaluate = Boolean(realm) && progress.known && storeState.loaded;
  const transition = canEvaluate
    ? stepTutorialMachine({
        showing: storeState.showing,
        confirmed: storeState.confirmed,
        ctx,
        rules: lineRules,
        seen: progress.seen,
      })
    : { nextShowing: null, confirmedMoment: null, newlyCompleted: [] };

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

  const activeLine: TutorialDisplay | null =
    !canEvaluate || !lineRules
      ? null
      : transition.confirmedMoment !== null
        ? { moment: transition.confirmedMoment, rules: lineRules, status: "completed" }
        : transition.nextShowing !== null
          ? { moment: transition.nextShowing, rules: lineRules, status: "showing" }
          : null;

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

function useOpeningRules(rules: ExpeditionRules, realm: NativeRows["Structure"] | null): OpeningRules | null {
  const { setup } = useGame();
  const now = useNowSeconds();
  useNativeRevision(["HomeAspect", "RealmKnowledge", "BoardRules", "ResourceRule"]);
  const stores = useRealmStores(realm, rules);
  if (!realm) return null;
  const slice = setup.store.get("SliceRules", { game_id: realm.game_id });
  const pickBase = readPickEffectBase(setup.store, realm.game_id);
  const hasOutputRules =
    setup.store.get("BoardRules", { game_id: realm.game_id }) !== undefined &&
    setup.store.get("ResourceRule", { game_id: realm.game_id, resource_type: ResourcesIds.Knight }) !== undefined;
  if (!slice || !hasOutputRules || pickBase.staminaPerSecond === undefined || pickBase.revealStamina === undefined)
    return null;
  const knightsPerSecond = buildingRate(setup.store, realm, ResourcesIds.Knight, now);
  if (knightsPerSecond === undefined) return null;
  const tickSeconds = Number(slice.tick_config.armies_tick_in_seconds);
  const rawAspect = setup.store.get("HomeAspect", { game_id: realm.game_id, home: realm.entity_id })?.aspect;
  const ownAspect = rawAspect !== undefined ? catalogAspectId(rawAspect) : undefined;
  const clock = dayClock(rules, now);
  const bane = readDailyQuest(setup.store, realm.game_id, safeInteger(realm.entity_id), now)?.reading.known?.bane;
  return {
    ownAspect,
    knightsPerSecond,
    troopsAtHome: stores?.troops.amount ?? 0,
    deepTickSeconds: tickSeconds,
    deepLossPerTick: pickBase.deepLossPerTick,
    spireDepthFactor: previewRuinGuardBounds(2, 1)[0] / previewRuinGuardBounds(1, 0)[0],
    staminaPerSecond: pickBase.staminaPerSecond,
    staminaRefillFragments: nativeFragmentConstants.ITEM_PRICE_STAMINA_REFILL,
    relicMinutesPerTier: slice.relic_seconds_per_rank / 60,
    scoutExploreStamina: nativeRuleConstants.SCOUT_EXPLORE_STAMINA,
    exploreStamina: pickBase.revealStamina,
    dayLeftSeconds: clock.secondsLeft,
    bane: bane ? { name: baneFace(bane, setup.store, realm.game_id).name } : undefined,
  };
}

type OpeningInputs = {
  rules: ExpeditionRules;
  realm: NativeRows["Structure"];
  reached: ReadonlySet<string>;
  openedSurface: HudSurface | null;
  now: number;
  raceBoard: ReturnType<typeof useAspectBoard>;
  armies: DockArmy[];
  stores: ReturnType<typeof useRealmStores>;
  researchTree: ReturnType<typeof useResearchTree>;
  playerAddress: string | null;
  questOpen: boolean;
};

function useOpeningContext(
  rules: ExpeditionRules,
  realm: NativeRows["Structure"] | null,
  reached: ReadonlySet<string>,
  openedSurface: HudSurface | null,
): OpeningContext | null {
  const now = useNowSeconds();
  const raceBoard = useAspectBoard();
  const armies = useDockArmies(realm);
  const stores = useRealmStores(realm, rules);
  const researchTree = useResearchTree(realm);
  const playerAddress = useAccountStore((state) => state.account?.address ?? null);
  const questOpen = useQuestDockOpen();
  const select = useCallback(
    (store: NativeFactStore) =>
      realm
        ? readOpeningContext(store, {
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
          })
        : null,
    [rules, realm, reached, openedSurface, now, raceBoard, armies, stores, researchTree, playerAddress, questOpen],
  );
  return useNativeSelection(OPENING_CONTEXT_MODELS, select);
}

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
  const learned = store.get("RealmKnowledge", { game_id: realm.game_id, structure_id: home })?.learned ?? 0n;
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
  const hasBrokenBane = hasBaneQuorum && bane.endedAt !== 0 && bane.endedAt <= now;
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
    hasResearched: learned > 0n,
    questRunning: questReading?.state === "running",
    questProgressed: (questReading?.progress ?? 0n) > 0n,
    dailyQuestClaimable,
    dailyQuestClaimed,
    hasWellLore: researchTier(learned, research.ROW_LORE) >= research.LORE_WELLS,
    hasShrineLore: researchTier(learned, research.ROW_LORE) >= research.LORE_SHRINES,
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

import { hudCrowdedScenario, hudDeployScenario } from "./hud-crowded-scenario";
import { nativeOathConstants as oaths } from "@bibliothecadao/eternum/game-client";
import { spireAtEdgeScenario, spireTwoRingsScenario } from "./spire-at-edge-scenario";
import { BiomeType, RESOURCE_PRECISION_BIGINT, ResourcesIds, TroopType } from "@bibliothecadao/types";
import { oathPickScenario, withRageKeptElsewhere } from "./oath-pick-scenario";
import { oathSlotsScenario } from "./oath-slots-scenario";
import { battleTargetScenario, deepArmyBattleScenario, deepBattleTargetScenario } from "./battle-target-scenario";
import { deepTakeScenario } from "./deep-take-scenario";
import { townScenario } from "./town-scenario";
import { scoutsScenario } from "./scouts-scenario";
import { siteEffectsScenario } from "./site-effects-scenario";
import { boonDayFacts, warriorBaneScenario, workerBaneScenario } from "./boon-scenario";
import { staminaScenario } from "./stamina-scenario";
import { labQuestRulesFact, QUEST_SCENARIOS, questScenario } from "./quest-scenario";
import { aspectSettleInvitedScenario, aspectSettleScenario } from "./aspect-settle-scenario";
import { deepScenario, deepSpireScenario } from "./deep-scenario";
import { expiredRaceScenario, finishingRaceScenario, raceGoalFact, raceScenario } from "./race-scenario";
import { mapSitesScenario } from "./map-sites-scenario";
import { raceCrowdedScenario } from "./race-crowded-scenario";
import { aspects } from "@bibliothecadao/types";
import { actionsScenario } from "./actions-scenario";
import { panelsScenario } from "./panels-scenario";
import { relicsScenario } from "./relics-scenario";
import { mapSignsDeepScenario, mapSignsScenario } from "./map-signs-scenario";
import { etherealDepthsScenario } from "./ethereal-depths-scenario";
import { beastsScenario } from "./beasts-scenario";
import { layerSitesScenario } from "./layer-sites-scenario";
import { dayEndScenario } from "./day-end-scenario";
import { ambushScenario } from "./ambush-scenario";
import { afterBattleScenario, fightLostScenario, fightScenario } from "./after-battle-scenario";
import { achievementsScenario } from "./achievements-scenario";
import { cartScenario } from "./cart-scenario";
import { campScenario } from "./camp-scenario";
import { clearedCampScenario } from "./cleared-camp-scenario";
import { dayTurnScenario } from "./day-turn-scenario";
import { exploreScenario } from "./explore-scenario";
import { mapRingsScenario } from "./map-rings-scenario";
import { discoveryScenario } from "./discovery-scenario";
import { busyChatScenario } from "./busy-chat-scenario";
import { deepArmySkinsScenario, surfaceArmySkinsScenario } from "./army-skins-scenario";
import { farPlaceScenario } from "./far-place-scenario";
import { matchChatScenario } from "./match-chat-scenario";
import { LAB_LINKED_WALLET, type LabScenario, wire } from "@/testing/frontier/facts";
import { mergeScenario } from "./merge-scenario";
import { petWinScenario } from "./pet-win-scenario";
import { naturePlacesScenario } from "./nature-places-scenario";
import { paintedBuildingsScenario } from "./painted-buildings-scenario";
import { realmHeightScenario } from "./realm-height-scenario";
import { realmScenario, realmWorldScenario, withBarracks } from "./realm-scenario";
import { supplyPostScenario, veilBossScenario } from "./supply-post-scenario";
import { asEmpire, empireArmiesScenario, reinforceScenario } from "./reinforce-scenario";
import { researchScenario } from "./research-scenario";
import { bagScenario, refillsScenario, shopScenario } from "./shop-scenario";
import { campFarScenario, campFightOathScenario, campFightScenario } from "./camp-fight-scenario";
import { seasonOpensScenario } from "./season-opens-scenario";
import { firstTenScenario } from "./first-ten-scenario";
import { firstWinScenario } from "./first-win-scenario";
import { settleScenario } from "./settle-scenario";
import { COAST_BIOMES, shoresScenario } from "./shores-scenario";
import { discoveredSpireScenario, HIGH_GROUND, spireScenario } from "./spire-scenario";
import { storesScenario } from "./stores-scenario";
import { upkeepScenario } from "./upkeep-scenario";
import { visitScenario, watchingScenario } from "./visit-scenario";
import { wonderSkinScenario } from "./wonder-skin-scenario";
import {
  devconSkinScenario,
  goldenDevconSkinScenario,
  neighbourSkinScenario,
  starknetSkinScenario,
} from "./held-skin-scenario";

const OATH_REROLLS_HELD = 3;

const WHEAT_LEFT = 10n * RESOURCE_PRECISION_BIGINT;
const WHEAT_PER_SECOND = RESOURCE_PRECISION_BIGINT / 500n;

const wheatShort = (scenario: LabScenario): LabScenario => {
  const key = { game_id: 1, entity_id: 7, resource_type: ResourcesIds.Wheat };
  scenario.store.applyFacts([
    {
      model: "ResourceBalance",
      key: scenario.store.wireKeyOf("ResourceBalance", key)!,
      value: wire({ ...key, balance: WHEAT_LEFT }),
    },
    {
      model: "ResourceProduction",
      key: scenario.store.wireKeyOf("ResourceProduction", key) ?? "0xe7f1",
      value: wire({
        ...key,
        building_count: 1,
        production_rate: WHEAT_PER_SECOND,
        output_amount_left: 0n,
        last_settled_at: scenario.startsAt,
        remainder: 0,
      }),
    },
  ] as never);
  return scenario;
};

/** The games the lab plays, by name: each a fixture and the chain's answers to the commands it proves. */
export const LAB_SCENARIOS: Partial<Record<string, () => LabScenario>> = {
  spire: spireScenario,
  "spire-on-water": () => spireScenario(() => BiomeType.Ocean),
  "discovered-spire": discoveredSpireScenario,
  "spire-at-edge": spireAtEdgeScenario,
  "spire-two-rings": spireTwoRingsScenario,
  "site-effects": siteEffectsScenario,
  deep: () => deepScenario(),
  "deep-grown": () => {
    const scenario = deepScenario("grown");
    scenario.store.applyFacts([raceGoalFact(), ...boonDayFacts(scenario.store, 1, 1, {})]);
    return scenario;
  },
  "deep-settling": () => deepScenario("settling"),
  "deep-spire-settling": () => deepSpireScenario(),
  "deep-unopened": () => deepScenario("unopened"),
  "deep-crowded": () => deepScenario("crowded"),
  "deep-battle-target": deepBattleTargetScenario,
  "deep-take": deepTakeScenario,
  "deep-army-battle": deepArmyBattleScenario,
  "oath-battle-target": () => battleTargetScenario(true),
  race: raceScenario,
  ...Object.fromEntries(aspects.map(({ id }) => [`race-finishing-${id}`, () => finishingRaceScenario(id)])),
  "race-finished": () => raceScenario(true),
  "race-crowded": raceCrowdedScenario,
  "race-expired": expiredRaceScenario,
  panels: panelsScenario,
  relics: relicsScenario,
  "map-signs": () => mapSignsScenario(BiomeType.Grassland),
  "map-signs-snow": () => mapSignsScenario(BiomeType.Snow),
  "map-signs-dawn": () => mapSignsScenario(BiomeType.Grassland, 0.05),
  "map-signs-dusk": () => mapSignsScenario(BiomeType.Grassland, 0.95),
  "map-signs-deep": () => mapSignsDeepScenario(),
  "map-signs-deep-baned": () => mapSignsDeepScenario(true),
  "ethereal-depths": etherealDepthsScenario,
  "layer-sites": () => layerSitesScenario(0.05),
  "layer-sites-midday": () => layerSitesScenario(0.5),
  "layer-sites-dusk": () => layerSitesScenario(0.98),
  /** The spire's game opened on the home page, entered by its card's Resume: a way back home there is the app's own. */
  "from-home": () => ({ ...withBarracks(spireScenario()), entersFromHome: true }),
  "whats-new": () => ({ ...withBarracks(spireScenario()), asks: ["whats-new"] }),
  "wheat-short": () => wheatShort(withBarracks(spireScenario())),
  "wonder-skin": wonderSkinScenario,
  "devcon-skin": devconSkinScenario,
  "devcon-golden-skin": goldenDevconSkinScenario,
  "starknet-skin": starknetSkinScenario,
  "neighbour-skin": neighbourSkinScenario,
  "army-skins-deep": () => deepArmySkinsScenario(true),
  "army-skins-deep-none": () => deepArmySkinsScenario(false),
  "army-skins-day": () => surfaceArmySkinsScenario(true, 0.5),
  "army-skins-day-none": () => surfaceArmySkinsScenario(false, 0.5),
  "army-skins-dusk": () => surfaceArmySkinsScenario(true, 0.95),
  "army-skins-dusk-none": () => surfaceArmySkinsScenario(false, 0.95),
  "bunker-ask": () => ({ ...withBarracks(spireScenario()), asks: ["starknet-bunker-ask"], entersFromHome: true }),
  actions: () => {
    const scenario = actionsScenario();
    scenario.store.applyFacts([labQuestRulesFact()]);
    return scenario;
  },
  "actions-empire": () => asEmpire(actionsScenario()),
  scouts: scoutsScenario,
  town: townScenario,
  "oath-slots": oathSlotsScenario,
  "oath-vitriol": () => oathPickScenario(false, deepScenario(), oaths.VITRIOL),
  "oath-pick": () => oathPickScenario(),
  "oath-pick-knights": () => oathPickScenario(false, spireScenario(), oaths.SKILL, TroopType.Knight),
  "oath-pick-archers": () => oathPickScenario(false, spireScenario(), oaths.SKILL, TroopType.Archer),
  "oath-pick-scouts": () => oathPickScenario(false, spireScenario(), oaths.SKILL, TroopType.Paladin),
  "oath-replace": () => withRageKeptElsewhere(oathPickScenario(true)),
  "oath-replace-rerolls": () => oathPickScenario(true, spireScenario(), oaths.POWER, undefined, OATH_REROLLS_HELD),
  "battle-target": battleTargetScenario,
  "high-ground": () => exploreScenario(HIGH_GROUND),
  "rings-surface": () => mapRingsScenario(0),
  "rings-veil": () => mapRingsScenario(1),
  "rings-hollow": () => mapRingsScenario(2),
  "day-end": dayEndScenario,
  realm: realmScenario,
  "realm-world": realmWorldScenario,
  "realm-height": realmHeightScenario,
  "merge-loses-training": mergeScenario("picked"),
  "merge-keeps-tapped": mergeScenario("tapped"),
  reinforce: reinforceScenario,
  "empire-armies": empireArmiesScenario,
  "hud-crowded": hudCrowdedScenario,
  "hud-deploy": hudDeployScenario,
  "supply-post": supplyPostScenario,
  "veil-boss": veilBossScenario,
  cart: cartScenario,
  achievements: achievementsScenario,
  "map-sites": mapSitesScenario,
  beasts: beastsScenario,
  "after-battle": afterBattleScenario,
  "camp-fight": () => campFightScenario(),
  "camp-fight-archers": () => campFightScenario(TroopType.Archer),
  "camp-fight-paladins": () => campFightScenario(TroopType.Paladin),
  "camp-fight-oath": campFightOathScenario,
  "camp-far": campFarScenario,
  camp: campScenario,
  "cleared-camp": clearedCampScenario,
  ...Object.fromEntries([1, 2, 3, 4, 5].map((seed) => [`first-win-${seed}`, () => firstWinScenario(seed)])),
  "first-ten": firstTenScenario,
  fight: fightScenario,
  "fight-lost": fightLostScenario,
  research: researchScenario,
  shop: shopScenario,
  refills: refillsScenario,
  bag: bagScenario,
  quest: () => questScenario(),
  ...QUEST_SCENARIOS,
  "bane-worker": workerBaneScenario,
  "bane-warrior": warriorBaneScenario,
  upkeep: upkeepScenario,
  stores: storesScenario,
  "stamina-mist": () => staminaScenario({ banes: [{ kind: "Traveller", sender: 2 }] }),
  "stamina-wind": () => staminaScenario({ boon: "Traveller" }),
  settle: settleScenario,
  "aspect-settle-held": () => ({
    ...aspectSettleScenario(),
    wallet: LAB_LINKED_WALLET,
    held: [{ realmId: 4786, map: null }],
  }),
  "aspect-settle": aspectSettleScenario,
  "aspect-settle-invited": aspectSettleInvitedScenario,
  explore: () => exploreScenario(),
  discovery: discoveryScenario,
  ambush: () => ambushScenario(TroopType.Knight, TroopType.Archer),
  "ambush-archers": () => ambushScenario(TroopType.Archer, TroopType.Knight),
  "painted-buildings": () => paintedBuildingsScenario(),
  "kingdom-from-home": () => ({ ...paintedBuildingsScenario(), entersFromHome: true }),
  "pet-win": petWinScenario,
  "nature-places": naturePlacesScenario,
  visit: visitScenario,
  watching: watchingScenario,
  "far-place": farPlaceScenario,
  "busy-chat": busyChatScenario,
  "match-chat": matchChatScenario,
  "day-turn": dayTurnScenario("live"),
  "day-later": dayTurnScenario("later"),
  "day-turn-slow": dayTurnScenario("live", "late"),
  "day-later-short": dayTurnScenario("later", "capped"),
  "day-turn-asleep": dayTurnScenario("asleep"),
  "day-later-quiet": dayTurnScenario("later", "unplayed"),
  "day-later-skipped": dayTurnScenario("later", "skipped"),
  "day-later-ambushed": dayTurnScenario("later", "ambushed"),
  "day-later-played-on": dayTurnScenario("later", "played-on"),
  "season-opens": seasonOpensScenario,
  shores: () => shoresScenario(),
  ...Object.fromEntries(COAST_BIOMES.map((biome) => [`shore-${biome}`, () => shoresScenario(biome)])),
};

/** The lab game this tab plays: its scenario and the wall time its chain's clock started at. */
interface KeptLabGame {
  name: string;
  startedAt: number;
}

const KEPT_GAME = "lab.game";

/** Starts a lab game for this tab, its chain's clock from now. */
export const startLabGame = (name: string): KeptLabGame => {
  const game = { name, startedAt: Date.now() };
  try {
    window.sessionStorage.setItem(KEPT_GAME, JSON.stringify(game));
  } catch {
    // Storage refused: a reload of the game cannot find it again, and says so.
  }
  return game;
};

/** The lab game this tab started, for a reload of its route; null when it started none. */
export const keptLabGame = (): KeptLabGame | null => {
  try {
    const kept = window.sessionStorage.getItem(KEPT_GAME);
    return kept ? (JSON.parse(kept) as KeptLabGame) : null;
  } catch {
    return null;
  }
};

import { hudCrowdedScenario, hudDeployScenario } from "./hud-crowded-scenario";
import { nativeBaneConstants, nativeOathConstants as oaths } from "@bibliothecadao/eternum/game-client";
import { spireAtEdgeScenario, spireTwoRingsScenario } from "./spire-at-edge-scenario";
import { BiomeType, RESOURCE_PRECISION_BIGINT, ResourcesIds, TroopType } from "@bibliothecadao/types";
import { oathPickScenario } from "./oath-pick-scenario";
import { oathSlotsScenario } from "./oath-slots-scenario";
import {
  battleTargetScenario,
  deepArmyBattleScenario,
  deepBattleTargetScenario,
} from "../../testing/frontier/battle-target-scenario";
import { deepTakeScenario } from "../../testing/frontier/deep-take-scenario";
import { townScenario } from "./town-scenario";
import { scoutsScenario } from "../../testing/frontier/scouts-scenario";
import { siteEffectsScenario } from "../../testing/frontier/site-effects-scenario";
import {
  baneEconomyScenario,
  baneScenario,
  bloodMoonScenario,
  withWorldBane,
} from "../../testing/frontier/bane-scenario";
import { staminaScenario } from "../../testing/frontier/stamina-scenario";
import { questScenario } from "../../testing/frontier/quest-scenario";
import { aspectSettleInvitedScenario, aspectSettleScenario } from "./aspect-settle-scenario";
import { deepScenario, deepSpireScenario } from "../../testing/frontier/deep-scenario";
import { expiredRaceScenario, raceScenario } from "../../testing/frontier/race-scenario";
import { mapSitesScenario } from "./map-sites-scenario";
import { raceCrowdedScenario } from "./race-crowded-scenario";
import { actionsScenario } from "../../testing/frontier/actions-scenario";
import { economyScenario } from "./economy-scenario";
import { panelsScenario } from "./panels-scenario";
import { relicsScenario } from "../../testing/frontier/relics-scenario";
import { mapSignsDeepScenario, mapSignsScenario } from "../../testing/frontier/map-signs-scenario";
import { etherealDepthsScenario } from "./ethereal-depths-scenario";
import { layerSitesScenario } from "./layer-sites-scenario";
import { dayEndScenario } from "../../testing/frontier/day-end-scenario";
import {
  afterBattleScenario,
  fightLostScenario,
  fightScenario,
  pointSpentScenario,
} from "../../testing/frontier/after-battle-scenario";
import { campScenario } from "./camp-scenario";
import { clearedCampScenario } from "./cleared-camp-scenario";
import { dayTurnScenario } from "../../testing/frontier/day-turn-scenario";
import { exploreScenario } from "../../testing/frontier/explore-scenario";
import { regionEdgeScenario } from "../../testing/frontier/region-edge-scenario";
import { discoveryScenario } from "./discovery-scenario";
import { busyChatScenario } from "./busy-chat-scenario";
import { farPlaceScenario } from "./far-place-scenario";
import { LAB_LINKED_WALLET, type LabScenario, wire } from "@/testing/frontier/facts";
import { seasonThanksRows } from "@/testing/frontier/season-thanks-scenario";
import { LAB_SESSION } from "@/shell/lab/app-lab-fixtures";
import { mergeScenario } from "./merge-scenario";
import { paintedBuildingsScenario } from "./painted-buildings-scenario";
import { realmHeightScenario } from "./realm-height-scenario";
import {
  realmScenario,
  realmWorldScenario,
  uniqueBuiltScenario,
  withBarracks,
} from "../../testing/frontier/realm-scenario";
import { supplyPostScenario } from "./supply-post-scenario";
import { empireArmiesScenario, reinforceScenario } from "./reinforce-scenario";
import { researchScenario } from "./research-scenario";
import { bagScenario, shopScenario } from "../../testing/frontier/shop-scenario";
import { ruinFarScenario, ruinFightOathScenario, ruinFightScenario } from "./ruin-fight-scenario";
import { seasonOpensScenario } from "./season-opens-scenario";
import { settleScenario } from "./settle-scenario";
import { discoveredSpireScenario, HIGH_GROUND, spireScenario } from "../../testing/frontier/spire-scenario";
import { upkeepScenario } from "../../testing/frontier/upkeep-scenario";
import { visitScenario } from "./visit-scenario";
import { wonderSkinScenario } from "./wonder-skin-scenario";
import { devconSkinScenario, goldenDevconSkinScenario } from "./devcon-skin-scenario";
import { starknetSkinScenario } from "./starknet-skin-scenario";

const SEASON_PLAYERS = 512;
const BANE_LIFTS_AFTER_SECONDS = 45;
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

const thankedPlayer = (scenario: LabScenario): LabScenario => {
  scenario.store.applyFacts(seasonThanksRows(scenario.player, LAB_SESSION.user.realmsId) as never);
  return { ...scenario, noteUnread: true, players: SEASON_PLAYERS };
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
  "deep-grown": () => deepScenario("grown"),
  "deep-middle": () => deepScenario("middle"),
  "deep-settling": () => deepScenario("settling"),
  "deep-spire-settling": () => deepSpireScenario(),
  "deep-unopened": () => deepScenario("unopened"),
  "deep-crowded": () => deepScenario("crowded"),
  "deep-battle-target": deepBattleTargetScenario,
  "deep-take": deepTakeScenario,
  "deep-army-battle": deepArmyBattleScenario,
  "oath-battle-target": () => battleTargetScenario(true),
  race: raceScenario,
  "race-finished": () => raceScenario(true),
  "race-crowded": raceCrowdedScenario,
  "race-expired": expiredRaceScenario,
  economy: economyScenario,
  panels: panelsScenario,
  relics: relicsScenario,
  "map-signs": () => mapSignsScenario(BiomeType.Grassland),
  "map-signs-snow": () => mapSignsScenario(BiomeType.Snow),
  "map-signs-dawn": () => mapSignsScenario(BiomeType.Grassland, { daySpent: 0.05 }),
  "map-signs-dusk": () => mapSignsScenario(BiomeType.Grassland, { daySpent: 0.95 }),
  "map-signs-lifting": () => mapSignsScenario(BiomeType.Grassland, { liftsAfter: BANE_LIFTS_AFTER_SECONDS }),
  "map-signs-deep": () => mapSignsDeepScenario(),
  "map-signs-deep-baned": () => mapSignsDeepScenario({}),
  "map-signs-deep-lifting": () => mapSignsDeepScenario({ liftsAfter: BANE_LIFTS_AFTER_SECONDS }),
  "ethereal-depths": etherealDepthsScenario,
  "layer-sites": () => layerSitesScenario(0.05),
  "layer-sites-midday": () => layerSitesScenario(0.5),
  "layer-sites-dusk": () => layerSitesScenario(0.98),
  /** The spire's game opened on the home page, entered by its card's Resume: a way back home there is the app's own. */
  "from-home": () => ({ ...withBarracks(spireScenario()), entersFromHome: true }),
  "whats-new": () => thankedPlayer(withBarracks(spireScenario())),
  "wheat-short": () => wheatShort(withBarracks(spireScenario())),
  "wonder-skin": wonderSkinScenario,
  "devcon-skin": devconSkinScenario,
  "devcon-golden-skin": goldenDevconSkinScenario,
  "starknet-skin": starknetSkinScenario,
  actions: actionsScenario,
  scouts: scoutsScenario,
  town: townScenario,
  "oath-slots": oathSlotsScenario,
  "oath-vitriol": () => oathPickScenario(false, deepScenario(), oaths.VITRIOL),
  "oath-pick": () => oathPickScenario(),
  "oath-pick-knights": () => oathPickScenario(false, spireScenario(), oaths.SKILL, TroopType.Knight),
  "oath-pick-archers": () => oathPickScenario(false, spireScenario(), oaths.SKILL, TroopType.Archer),
  "oath-pick-scouts": () => oathPickScenario(false, spireScenario(), oaths.SKILL, TroopType.Paladin),
  "oath-replace": () => oathPickScenario(true),
  "oath-replace-rerolls": () => oathPickScenario(true, spireScenario(), oaths.POWER, undefined, OATH_REROLLS_HELD),
  "battle-target": battleTargetScenario,
  "high-ground": () => exploreScenario(HIGH_GROUND),
  "region-edge": regionEdgeScenario,
  "day-end": dayEndScenario,
  realm: realmScenario,
  "unique-built": uniqueBuiltScenario,
  "realm-world": realmWorldScenario,
  "realm-height": realmHeightScenario,
  "merge-loses-training": mergeScenario("picked"),
  "merge-keeps-tapped": mergeScenario("tapped"),
  reinforce: reinforceScenario,
  "empire-armies": empireArmiesScenario,
  "hud-crowded": hudCrowdedScenario,
  "hud-deploy": hudDeployScenario,
  "supply-post": supplyPostScenario,
  "map-sites": mapSitesScenario,
  "after-battle": afterBattleScenario,
  "point-spent": pointSpentScenario,
  "ruin-fight": () => ruinFightScenario(),
  "ruin-fight-archers": () => ruinFightScenario(TroopType.Archer),
  "ruin-fight-paladins": () => ruinFightScenario(TroopType.Paladin),
  "ruin-fight-oath": ruinFightOathScenario,
  "ruin-far": ruinFarScenario,
  camp: campScenario,
  "cleared-camp": clearedCampScenario,
  fight: fightScenario,
  "fight-lost": fightLostScenario,
  research: researchScenario,
  shop: shopScenario,
  bag: bagScenario,
  quest: questScenario,
  "bane-world": () => baneScenario("world"),
  "bane-economy": baneEconomyScenario,
  "bane-again": () => baneScenario("again"),
  "bane-late": () => baneScenario("late"),
  "bane-team": () => baneScenario("team"),
  "bane-blood-moon": bloodMoonScenario,
  "bane-mist-tide": () => withWorldBane(staminaScenario(false), nativeBaneConstants.MIST_TIDE),
  upkeep: upkeepScenario,
  "stamina-mist": () => staminaScenario(false),
  "stamina-wind": () => staminaScenario(true),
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
  "painted-buildings": () => paintedBuildingsScenario(),
  visit: visitScenario,
  "far-place": farPlaceScenario,
  "busy-chat": busyChatScenario,
  "day-turn": dayTurnScenario("live"),
  "day-later": dayTurnScenario("later"),
  "day-turn-slow": dayTurnScenario("live", "late"),
  "day-later-short": dayTurnScenario("later", "capped"),
  "day-turn-asleep": dayTurnScenario("asleep"),
  "day-later-quiet": dayTurnScenario("later", "unplayed"),
  "day-later-skipped": dayTurnScenario("later", "skipped"),
  "day-later-played-on": dayTurnScenario("later", "played-on"),
  "season-opens": seasonOpensScenario,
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

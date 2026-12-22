import { hash } from "starknet";
import { CONTRACT } from "../../packages/types/src/constants/contract-constants";
import { aspects } from "../../packages/types/src/constants/aspects";
import { questCatalog, worldBanes } from "../../packages/types/src/constants/quests";
import { CHECK_GAME_PREFIX, seasonGameName } from "../../packages/types/src/constants/seasons";
import { FRAGMENT_SPEND_COMMANDS } from "../../packages/types/src/constants/shop";
import { RESOURCE_PRECISION } from "../../packages/types/src/constants/utils";
import { ResourcesIds } from "../../packages/types/src/constants/resource-ids";
import { HERALD_GAME_FINALIZED_CLOSE } from "../../packages/core/src/sync/herald-http-types";
import { HERALD_ROUTES, HERALD_STREAM, type HeraldRoute } from "../../packages/core/src/sync/herald-routes";
import { realmSyllables } from "../../packages/types/src/words/names";
import { NO_WORLD_BANE, worldBanePercent } from "../../packages/core/src/client/views/banes";
import { triumphPercentsOf } from "../../packages/core/src/client/views/triumphs";
import { FIRST_RELEASE_NAMING_UNHELD_HOMES } from "../../packages/core/src/utils/realm";
import { REALM_SKIN_FAMILIES } from "../../packages/core/src/utils/realm-skin";
import { BAG_ORDERS, DAY_BAG, DAY_UNITS_PER_BAG, DAYS_PER_BAG } from "../../packages/core/src/utils/days";
import { DAILY_QUEST_SALT } from "../../packages/core/src/utils/daily-quest";
import { EXPEDITION_LAYERS, HOLLOW_DEPTH, isGuardedSite, siteKindOf } from "../../packages/core/src/utils/expeditions";
import { StructureType } from "../../packages/types/src/constants/structures";
import { STORY_PARTICIPANT_MEMBERS } from "../../packages/core/src/client/story-participants";
import { SCOPE_INPUT_MODELS, SCOPE_RULE_MODELS } from "../../packages/core/src/sync/model-manifest";
import { worldView } from "../../packages/core/src/client/world-view";
import schema from "../../contracts/l3/world-native/schema/schema.json";
import { GAME_FAMILIES } from "../../config/source/common/native-preset-modes";
import { FRONTIER_SEASONS } from "../../config/source/frontier/season";
import { frontierSeasonOnePreset } from "../../config/source/frontier/season-one";
import { QUEST_MODEL_SELECTOR } from "./quest-models";
import {
  HISTORY_PAGE_DEFAULT,
  HISTORY_PAGE_LIMIT,
  QUERY_PAGE_DEFAULT,
  QUERY_PAGE_LIMIT,
  ROSTER_PAGE_DEFAULT,
  ROSTER_PAGE_LIMIT,
  SNAPSHOT_ROW_LIMIT,
  STATS_CACHE_SECONDS,
  STREAMS_PER_ADDRESS,
} from "../../packages/core/src/sync/herald-http-limits";
import { WATCH_LINES } from "./watch-lines";
import { GAMEPLAY_REJECTED } from "../../packages/provider/src/native-receipt";
import {
  nativeFragmentConstants,
  nativeQuestConstants,
  nativeRaceConstants,
} from "../../contracts/l3/world-native/schema/balance.gen";
import { nativeReleaseConstants, nativeTilePackingConstants } from "../../contracts/l3/world-native/schema/client.gen";
import { nativeCommandBits } from "../../contracts/l3/world-native/schema/commands.gen";

const fieldNames: any = new Proxy({}, { get: (_, field) => field });

const routeRow = ({ path, reads }: HeraldRoute) => ({
  path,
  parameters: typeof reads === "string" ? null : Object.keys(reads),
  repeated: typeof reads === "string" ? [] : Object.keys(reads).filter((parameter) => reads[parameter] === "many"),
});

const tables = {
  routes: Object.entries(HERALD_ROUTES).map(([name, route]) => ({ name, ...routeRow(route) })),
  stream: routeRow(HERALD_STREAM),
  aspects: aspects.map(({ id }) => id),
  frontierSeasons: FRONTIER_SEASONS.map(({ season, gamesFrom }) => ({
    season,
    gamesFrom: Date.parse(gamesFrom) / 1000,
  })),
  scopeInputModels: SCOPE_INPUT_MODELS,
  scopeRuleModels: SCOPE_RULE_MODELS,
  days: {
    perBag: DAYS_PER_BAG,
    unitsPerBag: DAY_UNITS_PER_BAG,
    bagOrders: Number(BAG_ORDERS),
    bagSalt: `0x${DAY_BAG.toString(16)}`,
  },
  expeditionLayers: EXPEDITION_LAYERS,
  hollowDepth: HOLLOW_DEPTH,
  limits: {
    rosterDefault: ROSTER_PAGE_DEFAULT,
    roster: ROSTER_PAGE_LIMIT,
    queryDefault: QUERY_PAGE_DEFAULT,
    query: QUERY_PAGE_LIMIT,
    snapshotRows: SNAPSHOT_ROW_LIMIT,
    historyDefault: HISTORY_PAGE_DEFAULT,
    history: HISTORY_PAGE_LIMIT,
    statsCacheSeconds: STATS_CACHE_SECONDS,
    streams: STREAMS_PER_ADDRESS,
  },
  quest: nativeQuestConstants,
  fragment: nativeFragmentConstants,
  race: nativeRaceConstants,
  release: nativeReleaseConstants,
  homeRingSelector: hash.getSelectorFromName(worldView(schema, "expedition_home_ring")),
  playSelector: hash.getSelectorFromName("play"),
  gameplayRejectedSelector: `0x${GAMEPLAY_REJECTED.toString(16)}`,
  tilePacking: {
    biomeScale: BigInt(nativeTilePackingConstants.BIOME_SCALE).toString(),
    rewardExtractedFlag: BigInt(nativeTilePackingConstants.REWARD_EXTRACTED_FLAG).toString(),
  },
  commandBits: nativeCommandBits,
  questIds: questCatalog.map(({ id }) => id),
  dailyQuestSalt: DAILY_QUEST_SALT,
  questModelSelectors: QUEST_MODEL_SELECTOR,
  worldBanes: worldBanes.map(({ id, quest }) => ({ id, quest, percent: worldBanePercent(fieldNames, id) })),
  noWorldBane: NO_WORLD_BANE,
  quietDays: frontierSeasonOnePreset.banes.quietDays,
  triumphPercents: triumphPercentsOf(fieldNames),
  fragmentSpendCommands: FRAGMENT_SPEND_COMMANDS,
  realmSkins: REALM_SKIN_FAMILIES,
  questLevelStep: CONTRACT.questLevelStep,
  resourcePrecision: RESOURCE_PRECISION,
  finalizedClose: HERALD_GAME_FINALIZED_CLOSE,
  siteKinds: Object.values(StructureType)
    .filter((category): category is StructureType => typeof category === "number" && isGuardedSite(category))
    .map((category) => ({ category, kind: siteKindOf(category) })),
  storyParticipants: STORY_PARTICIPANT_MEMBERS,
  frontierRewardResources: { lords: ResourcesIds.Lords, essence: ResourcesIds.Essence, labor: ResourcesIds.Labor },
  gameFamilies: GAME_FAMILIES,
  seasonNamePrefix: seasonGameName(0).slice(0, -1),
  checkGamePrefix: CHECK_GAME_PREFIX,
  realmSyllables: realmSyllables(),
  firstReleaseNamingUnheldHomes: FIRST_RELEASE_NAMING_UNHELD_HOMES,
  watch: WATCH_LINES,
};

process.stdout.write(JSON.stringify(tables));

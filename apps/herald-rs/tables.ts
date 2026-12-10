import { CONTRACT } from "../../packages/types/src/constants/contract-constants";
import { aspects } from "../../packages/types/src/constants/aspects";
import { questCatalog, worldBanes } from "../../packages/types/src/constants/quests";
import { CATCH_UP_LEVEL } from "../../packages/types/src/constants/realmLevels";
import { seasonGameName } from "../../packages/types/src/constants/seasons";
import { FRAGMENT_SPEND_COMMANDS } from "../../packages/types/src/constants/shop";
import { RESOURCE_PRECISION } from "../../packages/types/src/constants/utils";
import { REALM_FIRST, REALM_LAST, REALM_MIDDLE } from "../../packages/types/src/words/names";
import { NO_WORLD_BANE, worldBanePercent } from "../../packages/core/src/client/views/banes";
import { triumphPercentsOf } from "../../packages/core/src/client/views/triumphs";
import { FIRST_RELEASE_NAMING_UNHELD_HOMES } from "../../packages/core/src/utils/realm";
import { REALM_SKIN_FAMILIES } from "../../packages/core/src/utils/realm-skin";
import { STARKNET_REALM_SKIN } from "../../packages/core/src/utils/starknet-wallet-grant";
import { BAG_ORDERS, DAY_BAG, DAY_UNITS_PER_BAG, DAYS_PER_BAG } from "../../packages/core/src/utils/days";
import { DAILY_QUEST_SALT } from "../../packages/core/src/utils/daily-quest";
import { EXPEDITION_LAYERS } from "../../packages/core/src/utils/expeditions";
import { SCOPE_INPUT_MODELS } from "../../packages/core/src/sync/model-manifest";
import { GAME_FAMILIES } from "../../config/source/common/native-preset-modes";
import { frontierSeasonOnePreset } from "../../config/source/frontier/season-one";
import { QUEST_MODEL_SELECTOR } from "../herald/src/native/quest-models";
import {
  HISTORY_PAGE_LIMIT,
  ROSTER_PAGE_DEFAULT,
  ROSTER_PAGE_LIMIT,
  SNAPSHOT_ROW_LIMIT,
} from "../herald/src/http-limits";
import { NODE_HEALTH_FILE } from "../herald/src/node-health";
import {
  nativeBaneConstants,
  nativeFragmentConstants,
  nativeQuestConstants,
  nativeRaceConstants,
} from "../../contracts/l3/world-native/schema/balance.gen";
import { nativeReleaseConstants } from "../../contracts/l3/world-native/schema/client.gen";
import { nativeCommandBits } from "../../contracts/l3/world-native/schema/commands.gen";

const fieldNames = new Proxy({}, { get: (_, field) => field }) as Record<string, never>;

const tables = {
  aspects: aspects.map(({ id }) => id),
  scopeInputModels: SCOPE_INPUT_MODELS,
  nodeHealthFile: NODE_HEALTH_FILE,
  days: {
    perBag: DAYS_PER_BAG,
    unitsPerBag: DAY_UNITS_PER_BAG,
    bagOrders: Number(BAG_ORDERS),
    bagSalt: `0x${DAY_BAG.toString(16)}`,
  },
  expeditionLayers: EXPEDITION_LAYERS,
  limits: {
    history: HISTORY_PAGE_LIMIT,
    rosterDefault: ROSTER_PAGE_DEFAULT,
    roster: ROSTER_PAGE_LIMIT,
    snapshotRows: SNAPSHOT_ROW_LIMIT,
  },
  quest: nativeQuestConstants,
  bane: nativeBaneConstants,
  fragment: nativeFragmentConstants,
  race: nativeRaceConstants,
  release: nativeReleaseConstants,
  commandBits: nativeCommandBits,
  questIds: questCatalog.map(({ id }) => id),
  dailyQuestSalt: DAILY_QUEST_SALT,
  questModelSelectors: QUEST_MODEL_SELECTOR,
  worldBanes: worldBanes.map(({ id, quest }) => ({ id, quest, percent: worldBanePercent(fieldNames, id) })),
  noWorldBane: NO_WORLD_BANE,
  quietDays: frontierSeasonOnePreset.banes.quietDays,
  triumphPercents: triumphPercentsOf(fieldNames),
  fragmentSpendCommands: FRAGMENT_SPEND_COMMANDS,
  realmSkins: { ...REALM_SKIN_FAMILIES, STARKNET_REALM_SKIN },
  questLevelStep: CONTRACT.questLevelStep,
  catchUpLevel: CATCH_UP_LEVEL,
  resourcePrecision: RESOURCE_PRECISION,
  gameFamilies: GAME_FAMILIES,
  seasonNamePrefix: seasonGameName(0).slice(0, -1),
  realmSyllables: { first: REALM_FIRST, middle: REALM_MIDDLE, last: REALM_LAST },
  firstReleaseNamingUnheldHomes: FIRST_RELEASE_NAMING_UNHELD_HOMES,
};

process.stdout.write(JSON.stringify(tables));

import { safeInteger } from "./safe-integer";
import { entityMapPosition } from "./tile";
import { readFrontierBeast } from "./frontier-beast";
import { readExpeditionRules, structureMapPosition } from "./expeditions";
import {
  armyName,
  guardedSiteKind,
  deepSites,
  CapacityConfig,
  ContractAddress,
  ID,
  NEUTRAL_OWNER_NAME,
  UNCLAIMED_NAME,
  StructureType,
  sharedWords,
  siteName,
} from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { shortString } from "starknet";
import knownAddressesJSONData from "../data/known-addresses.json";
import { configManager } from "../managers/config-manager";
import { getHyperstructureName } from "./hyperstructure";
import { homeName } from "./realm";
import { isViewerOwner } from "./viewer";

const knownAddressesJSON: Record<string, string> = knownAddressesJSONData;

export const getEntityInfo = (entityId: ID, playerAccount: ContractAddress | null, store: NativeFactStore) => {
  const game_id = configManager.getActiveGameId();

  const explorer = store.get("ExplorerTroops", { game_id, explorer_id: entityId });
  const structure = store.get("Structure", { game_id, entity_id: entityId });

  let name = undefined;
  if (explorer) {
    const armyName = getArmyName(safeInteger(explorer.explorer_id), store);
    name = {
      name: armyName,
      originalName: armyName,
    };
  } else {
    if (structure) {
      name = getStructureName(structure, store);
    }
  }

  let owner = undefined;
  if (explorer) {
    owner = explorer.owner;
    const structureOwner = store.get("Structure", { game_id, entity_id: explorer.owner });
    owner = structureOwner?.owner;
  } else if (structure) {
    owner = structure.owner;
  }

  let capacityCategoryId: CapacityConfig;
  if (explorer) {
    capacityCategoryId = CapacityConfig.Army;
  } else if (structure) {
    // hmm
    capacityCategoryId = CapacityConfig.Storehouse;
  } else {
    capacityCategoryId = CapacityConfig.None;
  }

  const capacityKg = configManager.getCapacityConfigKg(capacityCategoryId);

  return {
    entityId,
    capacityKg: Number(capacityKg) || 0,
    position: explorer
      ? entityMapPosition(store, game_id, explorer.explorer_id)
      : structure
        ? structureMapPosition(store, structure)
        : undefined,
    owner,
    isMine: isViewerOwner(owner === undefined ? undefined : ContractAddress(owner), playerAccount),
    structureCategory: structure?.base.category,
    structure,
    explorer,
    name,
  };
};

export const getArmyName = (armyEntityId: ID, store: NativeFactStore) => {
  const named = store.get("EntityName", { game_id: configManager.getActiveGameId(), entity_id: armyEntityId });
  return named && named.name !== 0n ? shortString.decodeShortString(named.name.toString()) : armyName(armyEntityId);
};

export const getRealmName = (structure: NativeRows["Structure"], store: NativeFactStore) => {
  const { game_id } = structure;
  return homeName({
    realmId: structure.metadata.realm_id,
    homeId: structure.entity_id,
    hasWonder: structure.metadata.has_wonder,
    createdReleaseId: store.require("GameRelease", { game_id }).created_release_id,
    settledHome: store.get("SettledRealm", { game_id, realm_id: structure.metadata.realm_id })?.home ?? null,
  });
};

export const givenEntityName = (entityId: ID): string | undefined =>
  localStorage.getItem(`entity-name-${entityId}`)?.trim() || undefined;

export const readDeepSiteKind = (store: NativeFactStore, entityId: ID | bigint) => {
  const site = store.get("DeepSite", { game_id: configManager.getActiveGameId(), entity_id: entityId });
  if (!site) return undefined;
  const kind = deepSites.find(({ id }) => id === site.kind);
  if (!kind) throw new Error(`Unknown site kind ${site.kind}`);
  return kind;
};

export const siteIdentity = (entityId: ID, store: NativeFactStore | undefined, category?: StructureType) => {
  const gameId = configManager.getActiveGameId();
  const key = { game_id: gameId, entity_id: entityId };
  const site = store?.get("ExpeditionSite", key);
  const deep = store && !site ? readDeepSiteKind(store, entityId) : undefined;
  const type = site?.category ?? category ?? store?.get("Structure", key)?.base.category;
  const beast = site && store && readFrontierBeast(store, gameId, entityId);
  const kind = deep?.name ?? (type === undefined ? sharedWords.site : guardedSiteKind(type, beast));
  const originalName = store && readExpeditionRules(store, gameId) ? kind : siteName(entityId);
  return { name: givenEntityName(entityId) ?? originalName, originalName, kind };
};

export const isSite = (category: StructureType): boolean =>
  category !== StructureType.Realm && category !== StructureType.Hyperstructure;

export const getStructureName = (structure: NativeRows["Structure"], store: NativeFactStore) => {
  const entityId = safeInteger(structure.entity_id);
  if (isSite(structure.base.category)) return siteIdentity(entityId, store, structure.base.category);
  const originalName =
    structure.base.category === StructureType.Realm ? getRealmName(structure, store) : getHyperstructureName(structure);
  return { name: givenEntityName(entityId) ?? originalName, originalName };
};

export const getEntityName = (entityId: ID, store: NativeFactStore): string | undefined => {
  const game_id = configManager.getActiveGameId();
  if (store.get("ExplorerTroops", { game_id, explorer_id: entityId })) return getArmyName(entityId, store);
  const structure = store.get("Structure", { game_id, entity_id: entityId });
  return structure ? getStructureName(structure, store).name : undefined;
};

export const setEntityNameLocalStorage = (entityId: ID, name: string) => {
  localStorage.setItem(`entity-name-${entityId}`, name);
};

/**
 * A player who has not claimed a name (ruled): "Lord" and the account's last four characters, so two such players stay
 * apart and no surface shows an address or an email as a name.
 */
export const unclaimedPlayerName = (address: ContractAddress | string): string =>
  `${UNCLAIMED_NAME} ${BigInt(address).toString(16).padStart(4, "0").slice(-4)}`;

/**
 * The one display rule for an owner: the Vanguard for the zero address, which holds what no player does; else the
 * player's claimed name, else the unclaimed one; never an address.
 */
export const displayPlayerName = (address: ContractAddress | string, name: string | null | undefined): string =>
  BigInt(address) === 0n ? NEUTRAL_OWNER_NAME : name || unclaimedPlayerName(address);

/**
 * The name to show for a player, from the client that owns the store and its one name rule: a claimed name, the
 * unclaimed one, or that the name is waiting or unavailable (the game client's readPlayerName). Null where the client
 * names no one (a headless client); `displayPlayerName` then shows the unclaimed rule.
 */
export type PlayerNameResolver = (address: ContractAddress | string) => string | null;

export const getInternalAddressName = (address: string): string | undefined => {
  const normalizedAddress = BigInt(address).toString();
  return knownAddressesJSON[normalizedAddress];
};

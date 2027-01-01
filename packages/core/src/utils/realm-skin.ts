import { catalogAspectId, orderAspect, type AspectId } from "@bibliothecadao/types";
import { nativeIdentifiers, type NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { nativeCommandBits } from "../../../../contracts/l3/world-native/schema/commands.gen";
import type { NativeFactStore } from "../client/native-fact-store";

export const REALM_SKIN_FAMILIES = nativeIdentifiers.realmSkin;
export const REALM_SKIN_MODELS = ["RealmSkin", "AccountSkin", "EquippedSkin", "HomeAspect", "GameRegistry"] as const;

export const realmSkinEnabled = (commandMask: bigint): boolean =>
  (commandMask & BigInt(nativeCommandBits.SetAccountSkin)) !== 0n;

const {
  DEFAULT_REALM_SKIN,
  BASE_REALM_SKIN,
  SEASON_ONE_REALM_SKIN,
  WONDER_REALM_SKIN,
  DEVCON_REALM_SKIN,
  GOLDEN_DEVCON_REALM_SKIN,
  STARKNET_REALM_SKIN,
} = REALM_SKIN_FAMILIES;

interface RealmSkinHolding {
  readonly skins: readonly number[];
  readonly aspect: number | null;
  readonly hasWonder: boolean;
  readonly devUnlocked?: boolean;
}

export const holdsRealmSkin = (realm: RealmSkinHolding, family: number): boolean => {
  const devUnlocked = realm.devUnlocked === true;
  const hasAspect = realm.aspect !== null && realm.aspect !== 0;
  if (family === DEFAULT_REALM_SKIN || family === BASE_REALM_SKIN) return true;
  if (family === WONDER_REALM_SKIN) return realm.hasWonder || (devUnlocked && hasAspect);
  if (!isDrawnRealmSkin(family)) return false;
  const isUnlocked = realm.skins.includes(family) || devUnlocked;
  return isUnlocked && (family !== SEASON_ONE_REALM_SKIN || hasAspect);
};

export type DrawnRealmSkin =
  | typeof WONDER_REALM_SKIN
  | typeof SEASON_ONE_REALM_SKIN
  | typeof GOLDEN_DEVCON_REALM_SKIN
  | typeof DEVCON_REALM_SKIN
  | typeof STARKNET_REALM_SKIN
  | typeof BASE_REALM_SKIN;

export const DRAWN_REALM_SKINS: readonly DrawnRealmSkin[] = [
  WONDER_REALM_SKIN,
  SEASON_ONE_REALM_SKIN,
  GOLDEN_DEVCON_REALM_SKIN,
  DEVCON_REALM_SKIN,
  STARKNET_REALM_SKIN,
  BASE_REALM_SKIN,
];

const isDrawnRealmSkin = (family: number): family is DrawnRealmSkin =>
  DRAWN_REALM_SKINS.some((drawn) => drawn === family);

export const wornRealmSkinFamily = (realm: RealmSkinHolding, equipped: number): DrawnRealmSkin => {
  if (isDrawnRealmSkin(equipped) && holdsRealmSkin(realm, equipped)) return equipped;
  const natural: RealmSkinHolding = { ...realm, devUnlocked: false };
  return DRAWN_REALM_SKINS.find((family) => holdsRealmSkin(natural, family)) ?? BASE_REALM_SKIN;
};

export const equippedRealmSkin = (
  store: Pick<NativeFactStore, "get">,
  realm: Pick<NativeRows["Structure"], "game_id" | "entity_id" | "owner">,
): number =>
  store.get("EquippedSkin", { account: realm.owner, slot: 0 })?.skin ??
  store.get("RealmSkin", { game_id: realm.game_id, entity_id: realm.entity_id })?.family ??
  DEFAULT_REALM_SKIN;

type RealmSkinStructure = Pick<NativeRows["Structure"], "game_id" | "entity_id" | "owner"> & {
  readonly metadata: Pick<NativeRows["Structure"]["metadata"], "has_wonder" | "order">;
};

const ACCOUNT_SKINS: readonly number[] = [...DRAWN_REALM_SKINS, ...Object.values(nativeIdentifiers.armySkin)];

export const accountSkins = (store: Pick<NativeFactStore, "get">, account: bigint): number[] =>
  ACCOUNT_SKINS.filter((skin) => store.get("AccountSkin", { account, skin })?.held === true);

export const holdsWonder = (realm: Pick<RealmSkinStructure, "metadata">): boolean => realm.metadata.has_wonder;

export const realmOrderAspect = (order: number | undefined, homeAspect?: AspectId | null): AspectId | null => {
  if (homeAspect != null) return homeAspect;
  return order ? (orderAspect(order) ?? null) : null;
};

export const realmAspect = (
  store: Pick<NativeFactStore, "get">,
  realm: Pick<NativeRows["Structure"], "game_id" | "entity_id"> & {
    readonly metadata: Pick<NativeRows["Structure"]["metadata"], "order">;
  },
): AspectId | null => {
  const homeAspect = store.get("HomeAspect", { game_id: realm.game_id, home: realm.entity_id })?.aspect;
  return realmOrderAspect(
    realm.metadata.order,
    homeAspect !== undefined && homeAspect !== 0 ? catalogAspectId(homeAspect) : null,
  );
};

export const devCosmeticsUnlocked = (game: { readonly dev_mode_on?: boolean } | null | undefined): boolean =>
  game?.dev_mode_on === true;

export const realmWornSkinFamily = (
  store: Pick<NativeFactStore, "get">,
  realm: RealmSkinStructure,
  aspect?: number | null,
): DrawnRealmSkin => {
  const resolvedAspect = aspect !== undefined ? aspect : realmAspect(store, realm);
  const devUnlocked = devCosmeticsUnlocked(store.get("GameRegistry", { game_id: realm.game_id }));
  return wornRealmSkinFamily(
    { hasWonder: holdsWonder(realm), skins: accountSkins(store, realm.owner), aspect: resolvedAspect, devUnlocked },
    equippedRealmSkin(store, realm),
  );
};

export const showsWonder = (realm: RealmSkinHolding, equipped: number = DEFAULT_REALM_SKIN): boolean =>
  wornRealmSkinFamily(realm, equipped) === WONDER_REALM_SKIN;

export const realmShowsWonder = (store: Pick<NativeFactStore, "get">, realm: RealmSkinStructure): boolean =>
  realmWornSkinFamily(store, realm) === WONDER_REALM_SKIN;

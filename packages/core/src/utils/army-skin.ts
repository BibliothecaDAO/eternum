import {
  type AspectId,
  TROOP_SKINS,
  troopTypeIndex,
  troopSkinFor,
  type TroopSkin,
  type TroopType,
} from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import { realmAspect } from "./realm-skin";

interface SkinnedArmy {
  readonly owner: bigint;
  readonly troop: TroopType;
  readonly aspect: AspectId | null;
}

export const troopSkinSlot = (troop: TroopType) => troopTypeIndex(troop) + 1;

export const selectedTroopSkin = (troop: TroopType, aspect: AspectId | null, selected: number | undefined) =>
  selected === undefined
    ? troopSkinFor(troop, aspect)
    : TROOP_SKINS.find((skin) => skin.troop === troop && skin.skin === selected);

export const wornTroopSkin = (
  store: Pick<NativeFactStore, "get">,
  { owner, troop, aspect }: SkinnedArmy,
): TroopSkin | undefined => {
  const selected = store.get("EquippedSkin", { account: owner, slot: troopSkinSlot(troop) });
  const skin = selectedTroopSkin(troop, aspect, selected?.skin);
  return skin && store.get("AccountSkin", { account: owner, skin: skin.skin })?.held === true ? skin : undefined;
};

export interface HomeTroops {
  readonly game_id: number;
  readonly home: bigint;
  readonly troop: TroopType;
}

export const homeTroopSkin = (
  store: Pick<NativeFactStore, "get">,
  { game_id, home, troop }: HomeTroops,
): TroopSkin | undefined => {
  const realm = store.get("Structure", { game_id, entity_id: home });
  return realm && wornTroopSkin(store, { owner: BigInt(realm.owner), troop, aspect: realmAspect(store, realm) });
};

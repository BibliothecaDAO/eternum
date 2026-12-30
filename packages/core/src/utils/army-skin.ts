import { type AspectId, troopSkinFor, type TroopSkin, type TroopType } from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import { realmAspect } from "./realm-skin";

interface SkinnedArmy {
  readonly owner: bigint;
  readonly troop: TroopType;
  readonly aspect: AspectId | null;
}

export const wornTroopSkin = (
  store: Pick<NativeFactStore, "get">,
  { owner, troop, aspect }: SkinnedArmy,
): TroopSkin | undefined => {
  const skin = troopSkinFor(troop, aspect);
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

import { type AspectId, troopSkinFor, type TroopSkin, type TroopType } from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";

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

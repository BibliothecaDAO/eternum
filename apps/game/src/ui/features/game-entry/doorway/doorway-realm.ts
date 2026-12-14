import { canonicalRealm, getRealmNameById } from "@bibliothecadao/eternum";
import { orderAspect } from "@bibliothecadao/types";

import type { DirectoryGame } from "@/shell/herald";
import { seasonPlayerHome } from "@/shell/season";
import { seasonRealm } from "@/shell/season-pick";

import { orderEmblem } from "@/ui/design-system/kit/order-emblem";

import type { DoorwayRealm } from "./doorway-screen";

export const toPaddedFeltAddress = (address: string | null | undefined): string | null => {
  if (!address) return null;
  try {
    return `0x${BigInt(address).toString(16).padStart(64, "0")}`;
  } catch {
    return null;
  }
};

const doorwayHome = ({ realmId, name }: { realmId: number | null; name: string | null }): DoorwayRealm | null => {
  if (realmId === null || name === null) return null;
  const realm = canonicalRealm(realmId);
  if (!realm) return null;
  return {
    name,
    emblem: realm.order === 0 ? null : orderEmblem(realm.order),
    aspect: realm.order === 0 ? null : orderAspect(realm.order),
  };
};

export const doorwayFoundedHome = (entry: Pick<DirectoryGame, "mode" | "player_state"> | null): DoorwayRealm | null => {
  const home = entry !== null && seasonRealm(entry) !== null ? doorwayHome(seasonPlayerHome(entry)) : null;
  return home !== null && entry?.mode !== "frontier" ? { ...home, aspect: null } : home;
};

export const doorwayHeldRealm = (realmId: number): DoorwayRealm | null =>
  doorwayHome({ realmId, name: getRealmNameById(realmId) });

import { holdOnce } from "@/hooks/store/use-actions-in-flight";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { type Angler, catchFish, type CaughtFish, keepFish } from "@bibliothecadao/eternum";
import { type NativeRows, safeInteger } from "@bibliothecadao/eternum/game-client";
import type { HexPosition } from "@bibliothecadao/types";

import { untilApplied } from "./action-outcome";
import { requireActiveGameClient } from "./active-game-client";

type Realm = NativeRows["Structure"];

export const anglerOf = (realm: Realm): Angler => {
  const { setup } = requireActiveGameClient();
  const signer = useAccountStore.getState().account;
  if (!signer) throw new Error("Only a signed-in player fishes");
  return {
    store: setup.store,
    realm,
    signer,
    orders: {
      catch_fish: (order) => untilApplied(setup.systemCalls.catch_fish(order)),
      keep_fish: (order) => untilApplied(setup.systemCalls.keep_fish(order)),
    },
  };
};

export const fishInPondOf = (realm: Realm, pond: HexPosition): Promise<CaughtFish | null> =>
  oneAtATime(realm, () => catchFish(anglerOf(realm), pond));

export const keepWaitingFish = (realm: Realm, pond: HexPosition, room: number): Promise<void | null> =>
  oneAtATime(realm, () => keepFish(anglerOf(realm), pond, room));

const oneAtATime = async <T>(realm: Realm, order: () => Promise<T>): Promise<T | null> => {
  try {
    return await holdOnce("fish", safeInteger(realm.entity_id), true, order);
  } catch (error) {
    toast.failed(error, words.fishing.failed);
    return null;
  }
};

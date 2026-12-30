import { sendOnce } from "@/hooks/store/use-actions-in-flight";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { LeftView } from "@/types";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";

import { type PetMove, petsToHouse, readPlaceRules, readRealmBoard } from "@bibliothecadao/eternum";
import { type NativeRows, safeInteger } from "@bibliothecadao/eternum/game-client";
import { BuildingType, type HexPosition } from "@bibliothecadao/types";

import { requireActiveGameClient } from "./active-game-client";

type Realm = NativeRows["Structure"];

export const movePets = async (realm: Realm, moves: readonly PetMove[]): Promise<void> => {
  const { setup } = requireActiveGameClient();
  const signer = useAccountStore.getState().account;
  if (!signer) throw new Error("A pet moves for a signed-in player only");
  let before: Promise<unknown> = Promise.resolve();
  const sent = moves.map((move) => {
    const earlier = before;
    before = sendOnce("pet", String(move.id), move, async () => {
      await earlier;
      return setup.systemCalls.house_pet({
        signer,
        entity_id: realm.entity_id,
        pet_id: move.id,
        pasture: move.pasture,
      });
    });
    return before;
  });
  try {
    await Promise.all(sent);
  } catch (error) {
    toast.failed(error, words.places.notHoused);
  }
};

export const offerNewPasture = (realm: Realm, plot: HexPosition): void => {
  const { store } = requireActiveGameClient().setup;
  const pasture = { ...plot, category: BuildingType.Pasture };
  if (petsToHouse(readPlaceRules(store, realm.game_id), readRealmBoard(store, realm), pasture).length === 0) return;
  const { setSelectedBuildingHex, setLeftNavigationView } = useUIStore.getState();
  setSelectedBuildingHex({ structureId: safeInteger(realm.entity_id), innerCol: plot.col, innerRow: plot.row });
  setLeftNavigationView(LeftView.EntityView);
};

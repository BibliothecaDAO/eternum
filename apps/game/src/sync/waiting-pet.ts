import { allInFlight, sendOnce } from "@/hooks/store/use-actions-in-flight";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { LeftView } from "@/types";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { nearestOpenPlot } from "@/ui/features/settlement/construction/plots";
import {
  afterMoves,
  configManager,
  freeRoom,
  type PetMove,
  petsToHouse,
  readPlaceRules,
  readRealmBoard,
} from "@bibliothecadao/eternum";
import { type NativeRows, safeInteger } from "@bibliothecadao/eternum/game-client";
import { BuildingType, type HexPosition } from "@bibliothecadao/types";

import { requireActiveGameClient } from "./active-game-client";

type Realm = NativeRows["Structure"];

export const pressWaitingPet = (petId: bigint): { sent: true } | { sent: false; plot: HexPosition | null } => {
  const moving = [...allInFlight("pet").values()];
  if (moving.some(({ id }) => id === petId)) return { sent: true };
  const { store } = requireActiveGameClient().setup;
  const realm = homeOf(petId);
  const pasture = freeRoom(readPlaceRules(store, realm.game_id), afterMoves(readRealmBoard(store, realm), moving));
  if (pasture) {
    void movePets(realm, [{ id: petId, pasture }]);
    return { sent: true };
  }
  const plot = nearestOpenPlot(store, realm) ?? null;
  if (plot) openBuildChoice(realm, plot, BuildingType.Pasture);
  return { sent: false, plot };
};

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

const homeOf = (petId: bigint): Realm => {
  const { store } = requireActiveGameClient().setup;
  const game_id = configManager.getActiveGameId();
  const { home_id } = store.require("Pet", { game_id, pet_id: petId });
  return store.require("Structure", { game_id, entity_id: home_id });
};

const openBuildChoice = (realm: Realm, { col, row }: HexPosition, build: BuildingType): void => {
  const ui = useUIStore.getState();
  ui.setSelectedBuildingHex({ structureId: safeInteger(realm.entity_id), innerCol: col, innerRow: row, build });
  ui.setLeftNavigationView(LeftView.ConstructionView);
};

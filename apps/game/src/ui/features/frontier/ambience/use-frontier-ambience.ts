import { useEffect } from "react";
import { configManager } from "@bibliothecadao/eternum";
import type { RealmLevels } from "@bibliothecadao/types";
import { useNativeRow } from "@/hooks/helpers/use-native-facts";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { requireActiveGameClient } from "@/sync/active-game-client";
import { type FrontierMoment, frontierArea } from "../music/frontier-pool";
import { frontierAmbience } from "./frontier-ambience";

/**
 * The level of the realm the Realm board shows, read as the board reads it (getRealmLevel), so a visited realm gives
 * its own; null off the board, and until the board's structure is in the store.
 */
const useRealmLevelOnBoard = (onBoard: boolean): RealmLevels | null => {
  const shown = useUIStore((state) => state.structureEntityId);
  const structure = useNativeRow(
    "Structure",
    onBoard ? { game_id: configManager.getActiveGameId(), entity_id: shown } : undefined,
  );
  return structure ? requireActiveGameClient().views.buildingTiles(shown).getRealmLevel(shown) : null;
};

/** Hands where the player is to Frontier's ambience whenever it changes, and fades it out when the music goes. */
export const useFrontierAmbience = (moment: FrontierMoment): void => {
  const area = frontierArea(moment);
  const realmLevel = useRealmLevelOnBoard(area === "realm");
  const { hour } = moment;
  useEffect(() => {
    frontierAmbience.setPlace({ area, hour, realmLevel });
  }, [area, hour, realmLevel]);
  useEffect(() => {
    return () => frontierAmbience.setPlace(null);
  }, []);
};

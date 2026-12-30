import { useEffect } from "react";
import { configManager } from "@bibliothecadao/eternum";
import type { RealmLevels } from "@bibliothecadao/types";
import { useNativeRow } from "@/hooks/helpers/use-native-facts";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { requireActiveGameClient } from "@/sync/active-game-client";
import { type FrontierMoment, frontierArea } from "../music/frontier-pool";
import { frontierAmbience } from "@/audio/ambience/frontier-ambience";

const useRealmLevelOnBoard = (onBoard: boolean): RealmLevels | null => {
  const shown = useUIStore((state) => state.structureEntityId);
  const structure = useNativeRow(
    "Structure",
    onBoard ? { game_id: configManager.getActiveGameId(), entity_id: shown } : undefined,
  );
  return structure ? requireActiveGameClient().views.buildingTiles(shown).getRealmLevel(shown) : null;
};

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

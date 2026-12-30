import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import {
  ACHIEVEMENT_MODELS,
  type GloryStanding,
  type NativeFactStore,
  type NativeRows,
  readGloryStanding,
} from "@bibliothecadao/eternum/game-client";
import { useCallback } from "react";

export const useGloryStanding = (realm: NativeRows["Structure"] | null): GloryStanding | null => {
  const select = useCallback(
    (store: NativeFactStore) => (realm && readGloryStanding(store, realm).known) ?? null,
    [realm],
  );
  return useNativeSelection(ACHIEVEMENT_MODELS, select);
};

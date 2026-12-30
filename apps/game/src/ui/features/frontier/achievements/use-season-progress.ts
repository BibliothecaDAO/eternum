import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import {
  ACHIEVEMENT_MODELS,
  type NativeFactStore,
  type NativeRows,
  readGloryStanding,
} from "@bibliothecadao/eternum/game-client";
import { newStepsOf, useSeenLines } from "./new-steps";
import { useCallback } from "react";

export const useSeasonProgress = (realm: NativeRows["Structure"] | null) => {
  const select = useCallback(
    (store: NativeFactStore) => (realm && readGloryStanding(store, realm).known) ?? null,
    [realm],
  );
  const standing = useNativeSelection(ACHIEVEMENT_MODELS, select);
  const seen = useSeenLines();
  return realm && standing ? { realm, standing, seen, fresh: newStepsOf(standing, seen) } : null;
};

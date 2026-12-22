import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { SeasonStage, TowerFoot } from "@/three/season/season-stage";
import type { RaceTowerEntry } from "@/three/race/aspect-race-world";
import type { UiNode } from "@/three/ui/ui-node";
import { lateLoads } from "@/utils/late-loads";

import type { useLayout } from "../frame/layout";
import { SEASON_DEEP } from "../season";
import { type StageMounting, useInterfaceStage } from "../three-page/use-interface-stage";

type Build = (feet: readonly TowerFoot[], width: number, height: number) => UiNode;

interface SeasonSceneInput {
  build: Build;
  layout: ReturnType<typeof useLayout>;
  towers: readonly RaceTowerEntry[];
  finishHeight: number;
}

const NO_FEET: readonly TowerFoot[] = [];

export const useSeasonScene = (input: SeasonSceneInput) => {
  const { build, layout } = input;
  const latest = useRef(input);
  latest.current = input;
  const [feet, setFeet] = useState(NO_FEET);
  const screen = useMemo(() => (width: number, height: number) => build(feet, width, height), [build, feet]);
  const mount = useCallback(
    async ({ onShown, ...mounting }: StageMounting): Promise<SeasonStage> => {
      const { mountSeasonStage } = await lateLoads.load(() => import("@/three/season/season-stage"));
      return mountSeasonStage({
        ...mounting,
        layout,
        deep: SEASON_DEEP,
        standings: latest.current.towers,
        finishHeight: latest.current.finishHeight,
        onTowerFeet: setFeet,
        onSceneShown: onShown,
      });
    },
    [layout],
  );
  const { stage, ...shown } = useInterfaceStage(screen, mount);

  const standings = JSON.stringify([input.towers, input.finishHeight]);
  useEffect(() => {
    stage?.setStandings(latest.current.towers, latest.current.finishHeight);
  }, [stage, standings]);

  return shown;
};

import { useEffect, useRef, useState } from "react";

import type { SeasonStage, TowerFoot } from "@/three/season/season-stage";
import type { RaceTowerEntry } from "@/three/race/aspect-race-world";
import { canDraw3d } from "@/three/renderer-backend";
import type { UiNode } from "@/three/ui/ui-node";
import { VIEW_STYLE } from "@/three/ui/ui-kit";
import { UiView } from "@/three/ui/ui-view";
import { IS_MOBILE } from "@/ui/config";
import { releaseRaceScene } from "@/ui/features/frontier/aspect/race-scene";
import { lateLoads } from "@/utils/late-loads";

import type { useLayout } from "../frame/layout";
import { SEASON_DEEP } from "../season";
import { useGraphicsDevice } from "./use-graphics-device";

type Build = (feet: readonly TowerFoot[], width: number, height: number) => UiNode;

export interface SeasonSceneInput {
  build: Build;
  layout: ReturnType<typeof useLayout>;
  towers: readonly RaceTowerEntry[];
  finishHeight: number;
}

const NO_FEET: readonly TowerFoot[] = [];

export const useSeasonScene = (input: SeasonSceneInput) => {
  const { build, layout } = input;
  const canvasHost = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const view = useRef<UiView | null>(null);
  const stage = useRef<SeasonStage | null>(null);
  const latest = useRef(input);
  latest.current = input;
  const [feet, setFeet] = useState(NO_FEET);
  const [scene, setScene] = useState<"opening" | "shown" | "blocked">("opening");
  const { device, replace: replaceDevice } = useGraphicsDevice();

  useEffect(() => {
    const shown = new UiView(surface.current!, VIEW_STYLE);
    view.current = shown;
    return () => {
      shown.dispose();
      view.current = null;
    };
  }, []);

  useEffect(() => {
    view.current!.show((width, height) => build(feet, width, height));
  }, [build, feet]);

  useEffect(() => {
    const host = canvasHost.current!;
    if (typeof ResizeObserver === "undefined" || !canDraw3d()) {
      setScene("blocked");
      return;
    }
    releaseRaceScene();
    let left = false;
    const failed = (cause: unknown) => {
      if (left) return;
      console.error("season_scene_failed", cause);
      setScene("blocked");
    };
    const syncDrawing = () => stage.current?.setPaused(document.visibilityState !== "visible");
    void lateLoads
      .load(() => import("@/three/season/season-stage"))
      .then(({ mountSeasonStage }) =>
        mountSeasonStage({
          host,
          surface: surface.current!,
          view: view.current!,
          layout,
          isMobileDevice: IS_MOBILE,
          search: new URL(device.href).search,
          deep: SEASON_DEEP,
          standings: latest.current.towers,
          finishHeight: latest.current.finishHeight,
          onTowerFeet: setFeet,
          onDeviceLost: ({ activeMode }) => !left && replaceDevice(activeMode),
          onSceneShown: () => !left && setScene("shown"),
          onError: failed,
        }),
      )
      .then((mounted) => {
        if (left) return mounted.dispose();
        stage.current = mounted;
        mounted.setStandings(latest.current.towers, latest.current.finishHeight);
        document.addEventListener("visibilitychange", syncDrawing);
        syncDrawing();
      })
      .catch(failed);
    return () => {
      left = true;
      document.removeEventListener("visibilitychange", syncDrawing);
      stage.current?.dispose();
      stage.current = null;
      setScene("opening");
    };
  }, [layout, device, replaceDevice]);

  const standings = JSON.stringify([input.towers, input.finishHeight]);
  useEffect(() => {
    stage.current?.setStandings(latest.current.towers, latest.current.finishHeight);
  }, [standings]);

  return { canvasHost, surface, ready: scene === "shown", blocked: scene === "blocked" };
};

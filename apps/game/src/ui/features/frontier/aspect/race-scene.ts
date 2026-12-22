import { useEffect } from "react";
import { canDraw3d } from "@/three/renderer-backend";
import { hrefAfterDeviceLoss } from "@/three/renderer-device-loss-recovery";
import type { AspectRaceRendererHandle } from "@/three/race/aspect-race-renderer";
import type { RaceDeep, RaceTowerEntry, TowerPlateAnchor } from "@/three/race/aspect-race-world";
import { IS_MOBILE } from "@/ui/config";
import { lateLoads } from "@/utils/late-loads";

export interface RaceSceneViewer {
  onAnchors(anchors: readonly TowerPlateAnchor[]): void;
  onReady(): void;
  onError(cause: unknown): void;
}

export interface ShownRaceScene {
  setStandings(standings: readonly RaceTowerEntry[], finishHeight: number): void;
  setActive(active: boolean): void;
  hide(): void;
}

interface RaceScene {
  href: string;
  host: HTMLElement;
  deep: RaceDeep;
  standings: readonly RaceTowerEntry[];
  finishHeight: number;
  handle: AspectRaceRendererHandle | null;
  viewer: RaceSceneViewer | null;
  active: boolean;
  deviceLost: boolean;
  released: boolean;
}

let scene: RaceScene | null = null;

export const canShowRaceScene = (): boolean => scene !== null || (typeof ResizeObserver !== "undefined" && canDraw3d());

export function showRaceScene(
  host: HTMLElement,
  race: { standings: readonly RaceTowerEntry[]; finishHeight: number; deep: RaceDeep },
  viewer: RaceSceneViewer,
): ShownRaceScene {
  const shown = scene ?? openRaceScene(host, race);
  shown.host = host;
  shown.viewer = viewer;
  setStandings(shown, race.standings, race.finishHeight);
  placeCanvas(shown);
  return {
    setStandings: (standings, finishHeight) => setStandings(shown, standings, finishHeight),
    setActive: (active) => {
      shown.active = active;
      syncDrawing(shown);
    },
    hide: () => {
      if (shown.viewer !== viewer) return;
      shown.viewer = null;
      shown.active = false;
      syncDrawing(shown);
      shown.handle?.canvas.remove();
    },
  };
}

export const useRaceSceneHeld = (): void => {
  useEffect(() => {
    return releaseRaceScene;
  }, []);
};

export function releaseRaceScene(): void {
  if (!scene) return;
  scene.released = true;
  discardHandle(scene);
  scene = null;
}

function openRaceScene(
  host: HTMLElement,
  race: { standings: readonly RaceTowerEntry[]; finishHeight: number; deep: RaceDeep },
): RaceScene {
  const opened: RaceScene = {
    href: window.location.href,
    host,
    deep: race.deep,
    standings: race.standings,
    finishHeight: race.finishHeight,
    handle: null,
    viewer: null,
    active: false,
    deviceLost: false,
    released: false,
  };
  scene = opened;
  mountRenderer(opened);
  return opened;
}

function mountRenderer(shown: RaceScene): void {
  shown.deviceLost = false;
  const failed = (cause: unknown) => {
    if (shown.released) return;
    shown.viewer?.onError(cause);
    if (scene === shown) releaseRaceScene();
  };
  void lateLoads
    .load(() => import("@/three/race/aspect-race-renderer"))
    .then(({ mountAspectRaceRenderer }) =>
      mountAspectRaceRenderer({
        isMobileDevice: IS_MOBILE,
        search: new URL(shown.href).search,
        size: () => [Math.max(1, shown.host.clientWidth), Math.max(1, shown.host.clientHeight)],
        standings: shown.standings,
        finishHeight: shown.finishHeight,
        deep: shown.deep,
        onAnchors: (anchors) => shown.viewer?.onAnchors(anchors),
        onDeviceLost: ({ activeMode }) => {
          shown.href = hrefAfterDeviceLoss(activeMode, shown.href);
          shown.deviceLost = true;
          syncDrawing(shown);
        },
        onError: failed,
      }),
    )
    .then((handle) => {
      if (shown.released) {
        handle.dispose();
        return;
      }
      handle.canvas.className = "race-stage__canvas";
      shown.handle = handle;
      handle.setStandings(shown.standings, shown.finishHeight);
      placeCanvas(shown);
      syncDrawing(shown);
    })
    .catch(failed);
}

function placeCanvas(shown: RaceScene): void {
  if (!shown.handle || !shown.viewer) return;
  shown.host.prepend(shown.handle.canvas);
  shown.viewer.onReady();
}

function discardHandle(shown: RaceScene): void {
  shown.handle?.dispose();
  shown.handle?.canvas.remove();
  shown.handle = null;
}

function setStandings(shown: RaceScene, standings: readonly RaceTowerEntry[], finishHeight: number): void {
  shown.standings = standings;
  shown.finishHeight = finishHeight;
  shown.handle?.setStandings(standings, finishHeight);
}

function syncDrawing(shown: RaceScene): void {
  if (shown.deviceLost && shown.active && shown.handle) {
    discardHandle(shown);
    mountRenderer(shown);
    return;
  }
  shown.handle?.setPaused(!shown.active || shown.deviceLost);
}

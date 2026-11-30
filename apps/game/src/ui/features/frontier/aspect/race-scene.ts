import { useEffect } from "react";
import type { AspectRaceRendererHandle } from "@/three/race/aspect-race-renderer";
import type { RaceDeep, RaceTowerEntry, TowerPlateAnchor } from "@/three/race/aspect-race-world";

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
  canvas: HTMLCanvasElement;
  standings: readonly RaceTowerEntry[];
  finishHeight: number;
  handle: AspectRaceRendererHandle | null;
  viewer: RaceSceneViewer | null;
  active: boolean;
  ready: boolean;
  released: boolean;
}

let scene: RaceScene | null = null;

export const canShowRaceScene = (): boolean => scene !== null || probeRenderer();

function probeRenderer(): boolean {
  if (typeof window === "undefined" || typeof ResizeObserver === "undefined") return false;
  try {
    const probe = document.createElement("canvas");
    const context = probe.getContext("webgl2") || probe.getContext("webgl");
    if (!context) return false;
    context.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function showRaceScene(
  host: HTMLElement,
  race: { standings: readonly RaceTowerEntry[]; finishHeight: number; deep: RaceDeep },
  viewer: RaceSceneViewer,
): ShownRaceScene {
  const shown = scene ?? buildRaceScene(race);
  shown.viewer = viewer;
  host.prepend(shown.canvas);
  setStandings(shown, race.standings, race.finishHeight);
  if (shown.ready) viewer.onReady();
  return {
    setStandings: (standings, finishHeight) => setStandings(shown, standings, finishHeight),
    setActive: (active) => {
      shown.active = active;
      syncPaused(shown);
    },
    hide: () => {
      if (shown.viewer !== viewer) return;
      shown.viewer = null;
      shown.active = false;
      syncPaused(shown);
      shown.canvas.remove();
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
  scene.handle?.dispose();
  scene.canvas.remove();
  scene = null;
}

function buildRaceScene(race: { standings: readonly RaceTowerEntry[]; finishHeight: number; deep: RaceDeep }) {
  const canvas = document.createElement("canvas");
  canvas.className = "race-stage__canvas";
  const built: RaceScene = {
    canvas,
    standings: race.standings,
    finishHeight: race.finishHeight,
    handle: null,
    viewer: null,
    active: false,
    ready: false,
    released: false,
  };
  scene = built;
  const failed = (cause: unknown) => {
    if (built.released) return;
    built.viewer?.onError(cause);
    if (scene === built) releaseRaceScene();
  };
  void import("@/three/race/aspect-race-renderer")
    .then(({ mountAspectRaceRenderer }) =>
      mountAspectRaceRenderer({
        canvas,
        standings: built.standings,
        finishHeight: built.finishHeight,
        deep: race.deep,
        onAnchors: (anchors) => built.viewer?.onAnchors(anchors),
        onError: failed,
        onReady: () => {
          built.ready = true;
          built.viewer?.onReady();
        },
      }),
    )
    .then((handle) => {
      if (built.released) {
        handle.dispose();
        return;
      }
      built.handle = handle;
      handle.setStandings(built.standings, built.finishHeight);
      syncPaused(built);
    })
    .catch(failed);
  return built;
}

function setStandings(shown: RaceScene, standings: readonly RaceTowerEntry[], finishHeight: number): void {
  shown.standings = standings;
  shown.finishHeight = finishHeight;
  shown.handle?.setStandings(standings, finishHeight);
}

function syncPaused(shown: RaceScene): void {
  shown.handle?.setPaused(!shown.active);
}

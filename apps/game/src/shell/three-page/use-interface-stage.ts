import { useEffect, useRef, useState } from "react";

import { canDraw3d, type RendererDeviceLostEvent } from "@/three/renderer-backend";
import { VIEW_STYLE } from "@/three/ui/ui-kit";
import { UiView, type UiScreen, type UiViewStyle } from "@/three/ui/ui-view";
import { IS_MOBILE } from "@/ui/config";
import { releaseRaceScene } from "@/ui/features/frontier/aspect/race-scene";

import { useGraphicsDevice } from "./use-graphics-device";

interface InterfaceStage {
  setPaused(paused: boolean): void;
  dispose(): void;
}

export interface StageMounting {
  host: HTMLElement;
  surface: HTMLElement;
  view: UiView;
  isMobileDevice: boolean;
  search: string;
  onDeviceLost(event: RendererDeviceLostEvent): void;
  onShown(): void;
  onError(cause: unknown): void;
}

export const useInterfaceStage = <Stage extends InterfaceStage>(
  build: UiScreen,
  mount: (mounting: StageMounting) => Promise<Stage>,
  style: UiViewStyle = VIEW_STYLE,
) => {
  const canvasHost = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const view = useRef<UiView | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [state, setState] = useState<"opening" | "shown" | "blocked">("opening");
  const { device, replace: replaceDevice } = useGraphicsDevice();

  useEffect(() => {
    const shown = new UiView(surface.current!, style);
    view.current = shown;
    return () => {
      shown.dispose();
      view.current = null;
    };
  }, [style]);

  useEffect(() => {
    view.current!.show(build);
  }, [build]);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined" || !canDraw3d()) {
      setState("blocked");
      return;
    }
    releaseRaceScene();
    let left = false;
    let mounted: Stage | null = null;
    const failed = (cause: unknown) => {
      if (left) return;
      console.error("interface_stage_failed", cause);
      setState("blocked");
    };
    const syncDrawing = () => mounted?.setPaused(document.visibilityState !== "visible");
    void mount({
      host: canvasHost.current!,
      surface: surface.current!,
      view: view.current!,
      isMobileDevice: IS_MOBILE,
      search: new URL(device.href).search,
      onDeviceLost: ({ activeMode }) => !left && replaceDevice(activeMode),
      onShown: () => !left && setState("shown"),
      onError: failed,
    })
      .then((opened) => {
        if (left) return opened.dispose();
        mounted = opened;
        setStage(opened);
        document.addEventListener("visibilitychange", syncDrawing);
        syncDrawing();
      })
      .catch(failed);
    return () => {
      left = true;
      document.removeEventListener("visibilitychange", syncDrawing);
      mounted?.dispose();
      setStage(null);
      setState("opening");
    };
  }, [mount, device, replaceDevice]);

  return { canvasHost, surface, stage, ready: state === "shown", blocked: state === "blocked" };
};

import { vi } from "vitest";

import { gameLayers } from "@/three/game-ui/game-layers";
import { UiView } from "@/three/ui/ui-view";

import { giveTestPageAnInterfaceSurface } from "./interface-surface";

export const sizeMatchPage = (width: number): void => {
  window.innerWidth = width;
  gameLayers.resize({ width, height: window.innerHeight });
};

const drawAPictureForEachScreen = (): (() => void) => {
  const { showWhenDrawn } = UiView.prototype;
  const asked = vi.spyOn(UiView.prototype, "showWhenDrawn").mockImplementation(function (this: UiView, build, shown) {
    showWhenDrawn.call(this, build, shown);
    queueMicrotask(() => this.takeStale());
  });
  return () => asked.mockRestore();
};

export const openMatchPage = (width: number) => {
  giveTestPageAnInterfaceSurface();
  const stopDrawing = drawAPictureForEachScreen();
  sizeMatchPage(width);
  const page = document.createElement("div");
  const web = document.createElement("div");
  page.append(web);
  document.body.append(page);
  const leave = gameLayers.standIn(page);
  return {
    page,
    web,
    close: () => {
      leave();
      stopDrawing();
      page.remove();
    },
  };
};

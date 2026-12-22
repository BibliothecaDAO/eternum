import { gameLayers } from "@/three/game-ui/game-layers";

import { giveTestPageAnInterfaceSurface } from "./interface-surface";

export const sizeMatchPage = (width: number): void => {
  window.innerWidth = width;
  gameLayers.resize({ width, height: window.innerHeight });
};

export const openMatchPage = (width: number) => {
  giveTestPageAnInterfaceSurface();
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
      page.remove();
    },
  };
};

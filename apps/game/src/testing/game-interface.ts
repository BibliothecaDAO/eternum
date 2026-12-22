import { type FramePlaceName, framePlaces } from "@/three/game-ui/frame-places";
import { gameLayers, openGameView } from "@/three/game-ui/game-layers";
import { hudLook } from "@/three/ui/hud-look";
import { column, type UiNode } from "@/three/ui/ui-node";
import { kitOf } from "@/three/ui/ui-kit";

import { giveTestPageAnInterfaceSurface } from "./interface-surface";

export const standGameInterfaceInTestPage = (): void => {
  giveTestPageAnInterfaceSurface();
  gameLayers.resize({ width: 390, height: 844 });
  gameLayers.standIn(document.body);
};

export const drawFramePlaceInTestPage = (
  place: FramePlaceName,
  { phone }: { phone: boolean },
): { surface: HTMLElement; close: () => void } => {
  standGameInterfaceInTestPage();
  const look = hudLook("frontier", phone);
  const { view, surface, close } = openGameView("frame", kitOf(look).viewStyle);
  const show = () =>
    view.show((width, height) =>
      column([framePlaces.partIn(place)?.build({ width, height, look })], { width, height }),
    );
  show();
  const unfollow = framePlaces.follow(show);
  return {
    surface,
    close: () => {
      unfollow();
      close();
    },
  };
};

const picturesOf = (node: UiNode | null | undefined | false): string[] => {
  if (!node) return [];
  if (node.kind === "image") return [node.url];
  return node.kind === "box" ? node.children.flatMap(picturesOf) : [];
};

export const picturesInFramePlace = (place: FramePlaceName, { phone }: { phone: boolean }): string[] =>
  picturesOf(framePlaces.partIn(place)?.build({ width: 390, height: 844, look: hudLook("frontier", phone) }));

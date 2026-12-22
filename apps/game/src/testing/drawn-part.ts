import { kitOf } from "@/three/ui/ui-kit";
import type { HudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";

import { giveTestPageAnInterfaceSurface } from "./interface-surface";

export const drawPart = (look: HudLook, node: UiNode): { surface: HTMLElement; clear: () => void } => {
  giveTestPageAnInterfaceSurface();
  const surface = document.createElement("div");
  document.body.append(surface);
  const view = new UiView(surface, kitOf(look).viewStyle);
  view.show(() => node);
  return {
    surface,
    clear: () => {
      view.dispose();
      surface.remove();
    },
  };
};

export const spokenName = (element: Element): string | null =>
  element.getAttribute("aria-label") ?? element.textContent;

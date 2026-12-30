import { useLayoutEffect, useRef } from "react";

import { useArmyKeyStore } from "@/three/map-plates/army-key";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";

import { giveTestPageAnInterfaceSurface } from "../interface-surface";

export const DrawnArmyKey = () => {
  const surface = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    giveTestPageAnInterfaceSurface();
    const view = new UiView(surface.current!, kitOf(hudLook("frontier", true)).viewStyle);
    const show = () => {
      const { key } = useArmyKeyStore.getState();
      view.show(() => column([key?.piece]));
    };
    show();
    const stop = useArmyKeyStore.subscribe(show);
    return () => {
      stop();
      view.dispose();
    };
  }, []);
  return <div ref={surface} data-on-the-map="" />;
};

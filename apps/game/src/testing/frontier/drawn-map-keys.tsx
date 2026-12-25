import { useLayoutEffect, useRef } from "react";

import { useMapKeyStore } from "@/three/map-plates/map-keys";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";

import { giveTestPageAnInterfaceSurface } from "../interface-surface";

export const DrawnMapKeys = () => {
  const surface = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    giveTestPageAnInterfaceSurface();
    const view = new UiView(surface.current!, kitOf(hudLook("frontier", true)).viewStyle);
    const show = () => {
      const { key } = useMapKeyStore.getState();
      view.show(() => column([key?.piece]));
    };
    show();
    const stop = useMapKeyStore.subscribe(show);
    return () => {
      stop();
      view.dispose();
    };
  }, []);
  return <div ref={surface} />;
};

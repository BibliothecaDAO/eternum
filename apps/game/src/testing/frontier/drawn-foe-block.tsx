import { useLayoutEffect, useRef } from "react";

import { useFoeBlockStore } from "@/three/map-plates/foe-block";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";

import { giveTestPageAnInterfaceSurface } from "../interface-surface";

const PIECES = ["ownTag", "tag", "line", "key"] as const;

export const DrawnFoeBlock = () => {
  const surface = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    giveTestPageAnInterfaceSurface();
    const view = new UiView(surface.current!, kitOf(hudLook("frontier", true)).viewStyle);
    const show = () => {
      const { block } = useFoeBlockStore.getState();
      const named = (piece: (typeof PIECES)[number], drawn: UiBox): UiBox =>
        column([drawn], { key: piece, element: { tag: "div", attributes: { "data-foe-block": piece } } });
      view.show(() => column(block ? PIECES.map((piece) => named(piece, block[piece])) : []));
    };
    show();
    const stop = useFoeBlockStore.subscribe(show);
    return () => {
      stop();
      view.dispose();
    };
  }, []);
  return <div ref={surface} />;
};

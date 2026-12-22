import { useLayoutEffect, useRef } from "react";

import { framePlaces } from "@/three/game-ui/frame-places";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";

import { giveTestPageAnInterfaceSurface } from "../interface-surface";

const LOOK = hudLook("frontier", true);
const SIZE = { width: 390, height: 844 };
const ONLY_SAID = '[role="tooltip"], [data-unit-details-popover]';

const tellAtOnce = (show: () => void): (() => void) => {
  const stand = framePlaces.stand.bind(framePlaces);
  framePlaces.stand = (name, part) => {
    const leave = stand(name, part);
    show();
    return () => {
      leave();
      show();
    };
  };
  return () => {
    framePlaces.stand = stand;
  };
};

export const DrawnSheet = () => {
  const surface = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    giveTestPageAnInterfaceSurface();
    const view = new UiView(surface.current!, kitOf(LOOK).viewStyle);
    const show = () => view.show(() => column([framePlaces.partIn("sheet")?.build({ ...SIZE, look: LOOK })], SIZE));
    show();
    const stop = tellAtOnce(show);
    return () => {
      stop();
      view.dispose();
    };
  }, []);
  return <div ref={surface} />;
};

export const seenText = (element: Element): string => {
  const seen = element.cloneNode(true) as Element;
  for (const said of seen.querySelectorAll(ONLY_SAID)) said.remove();
  return seen.textContent ?? "";
};

export const buttonSeen = (within: ParentNode, word: string): HTMLButtonElement | undefined =>
  [...within.querySelectorAll("button")].find((button) => seenText(button).startsWith(word));

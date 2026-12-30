import { useLayoutEffect, useRef } from "react";

import { type FramePlaceName, framePlaces } from "@/three/game-ui/frame-places";
import { type HudLook, hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";
import { readSafeArea } from "@/ui/features/frontier/frame/safe-area";

import { giveTestPageAnInterfaceSurface } from "../interface-surface";

const LOOK = hudLook("frontier", true);
const PHONE = { width: 390, height: 844 };
const ONLY_SAID = '[role="tooltip"], [data-unit-details-popover]';

const tellAtOnce = (show: () => void): (() => void) => {
  const stop = framePlaces.onUpdate(show);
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
    stop();
    framePlaces.stand = stand;
  };
};

export const DrawnSheet = ({
  place = "sheet",
  pageWidth = PHONE.width,
  look = LOOK,
}: {
  place?: FramePlaceName;
  pageWidth?: number;
  look?: HudLook;
}) => {
  const surface = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    giveTestPageAnInterfaceSurface();
    const { left, right } = readSafeArea(surface.current!)(pageWidth, PHONE.height);
    const size = { width: pageWidth - left - right, height: PHONE.height };
    const view = new UiView(surface.current!, kitOf(look).viewStyle);
    const show = () => view.show(() => column([framePlaces.partIn(place)?.build({ ...size, look })], size));
    show();
    const stop = tellAtOnce(show);
    return () => {
      stop();
      view.dispose();
    };
  }, [place, pageWidth, look]);
  return <div ref={surface} />;
};

export const seenText = (element: Element): string => {
  const seen = element.cloneNode(true) as Element;
  for (const said of seen.querySelectorAll(ONLY_SAID)) said.remove();
  return seen.textContent ?? "";
};

export const buttonSeen = (within: ParentNode, word: string): HTMLButtonElement | undefined =>
  [...within.querySelectorAll("button")].find((button) => seenText(button).startsWith(word));

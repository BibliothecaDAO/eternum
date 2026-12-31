import { HUD_SHEET } from "@/tokens";
import { useEffect, useState } from "react";
import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import type { MatchPage } from "../../game-ui/frame-places";
import { FigureRoll } from "../figure-roll";
import type { HudLook } from "../hud-look";
import { kitOf } from "../ui-kit";
import { colorOf, stack, type UiBox, type UiElement, type UiMove } from "../ui-node";
import { courtArt } from "./court";

export const useEventReveal = (scene: string) => {
  const [roll] = useState(() => new FigureRoll(wantsLessMotion));
  useEffect(() => {
    if (!scene || roll.isStill()) return;
    roll.play("opening", performance.now(), 900);
  }, [scene, roll]);
  return roll;
};

export const revealAt = (roll: FigureRoll, index: number, width: number, height: number): UiMove => {
  const opening = roll.shown("opening") ?? 0;
  const time = roll.isStill() ? 1 : 1 - (1 - opening) ** 0.25;
  const share = Math.min(1, Math.max(0, (time - index * 0.14) * 2));
  const left = (1 - share) ** 3;
  const scale = 1 - 0.15 * left;
  return { x: (width * (1 - scale)) / 2, y: (height * (1 - scale)) / 2 + 32 * left, scale, strength: 1 - left };
};

type EventFrame = Parameters<ReturnType<typeof kitOf>["frame"]>[0];

export const eventStage = (
  page: MatchPage,
  look: HudLook,
  frame: Omit<EventFrame, "width" | "maxHeight" | "body"> & { body: (inside: number) => EventFrame["body"] },
  layer: Pick<NonNullable<UiElement["layer"]>, "close" | "back">,
): UiBox => {
  const width = Math.min(780, page.width - 24);
  const maxHeight = page.height - page.headInset - page.footInset - 24;
  const dialog = kitOf(look).frame({
    iconUrl: courtArt.SUN,
    ...frame,
    width,
    maxHeight,
    body: frame.body(width - 2 * look.skin.window.inside),
  });
  return stack([dialog], {
    width: page.width,
    height: page.height,
    pad: [page.headInset, 0, page.footInset, 0],
    justify: "center",
    align: "center",
    paint: { fill: colorOf(HUD_SHEET.night, 0.78) },
    element: { tag: "div", layer: { modal: true, ...layer } },
  });
};

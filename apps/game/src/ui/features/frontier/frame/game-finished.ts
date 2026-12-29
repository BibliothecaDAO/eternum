import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { HUD_PART } from "./frame-marks";

export interface FinishedView {
  open: boolean;
  press: () => void;
}

export const finishedPill = (look: HudLook, { open, press }: FinishedView): UiBox =>
  kitOf(look).chip(words.topBar.gameFinished, {
    pill: true,
    iconUrl: iconUrl("victory"),
    label: words.topBar.gameFinished,
    press,
    expanded: open,
    attributes: HUD_PART,
  });

export const finishedCard = (
  { look, width, height }: FrameSpace,
  { seeResults, close }: { seeResults: () => void; close: () => void },
): UiBox => {
  const kit = kitOf(look);
  return kit.frame({
    title: words.topBar.gameEnded,
    label: words.topBar.gameFinished,
    banner: { eyebrow: words.seasonWord, artUrl: iconUrl("victory", 128), painting: "season-citadel" },
    width,
    maxHeight: height,
    attributes: HUD_PART,
    layer: { modal: false, close, closesOutside: true },
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    body: [],
    actions: [kit.button(words.topBar.seeResults, seeResults, { kind: "primary" })],
  });
};

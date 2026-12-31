import { text } from "@/three/ui/ui-node";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { HUD_PART } from "./frame-marks";

export interface FinishedView {
  open: boolean;
  press: () => void;
}

export const finishedPill = (look: HudLook, { open, press }: FinishedView): UiBox =>
  kitOf(look).chip(words.topBar.gameFinished, {
    pill: true,
    label: words.topBar.gameFinished,
    iconUrl: courtIcon("victory"),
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
    title: words.topBar.gameFinished,
    context: text(words.topBar.gameEnded, look.type.strong, look.tone.gold),
    width,
    maxHeight: height,
    attributes: HUD_PART,
    layer: { modal: false, close, closesOutside: true },
    closing: { label: words.close, close },
    body: [],
    actions: [kit.button(words.topBar.seeResults, seeResults, { kind: "primary" })],
  });
};

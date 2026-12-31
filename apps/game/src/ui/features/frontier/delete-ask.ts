import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";

const AFTER_WORD = 8;

export const deleteAsk = (look: HudLook, word: string, ask: () => void, disabled: boolean): UiBox => ({
  ...kitOf(look).button(word, ask, { kind: "bare", tint: "bad", size: "small", iconUrl: courtIcon("trash"), disabled }),
  pad: [0, AFTER_WORD, 0, 0],
  leastSidePad: 0,
});

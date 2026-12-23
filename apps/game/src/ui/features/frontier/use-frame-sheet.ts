import { useEffect } from "react";

import { playSound } from "@/audio/sound-cues";
import { useFramePart } from "@/hooks/use-frame-part";
import type { FramePart, FrameSpace } from "@/three/game-ui/frame-places";
import type { UiNode } from "@/three/ui/ui-node";
import { useMarkFrameOpen } from "@/ui/design-system/kit/open-frames";
import { useSheetCloses } from "@/ui/design-system/kit/sheet-closes";

interface FrameSheet {
  label: string;
  place?: "sheet" | "underBar" | "page";
  size?: FramePart["size"];
  close: () => void;
  build: (space: FrameSpace) => UiNode;
}

export const useFrameSheet = ({ label, place = "sheet", size, close, build }: FrameSheet): void => {
  useFramePart(place, { build, size });
  useMarkFrameOpen(label);
  useSheetCloses(close);
  useEffect(() => {
    playSound("ui.modal_open");
    return () => playSound("ui.modal_close");
  }, []);
};

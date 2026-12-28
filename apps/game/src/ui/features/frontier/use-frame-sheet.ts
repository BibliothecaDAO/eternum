import type { SoundId } from "@/audio/config/registry";
import { useFramePart } from "@/hooks/use-frame-part";
import type { FramePart, FrameSpace } from "@/three/game-ui/frame-places";
import type { UiNode } from "@/three/ui/ui-node";
import { useMarkFrameOpen } from "@/ui/design-system/kit/open-frames";
import { useSheetCloses } from "@/ui/design-system/kit/sheet-closes";
import { useSheetSounds } from "@/ui/design-system/kit/front-sounds";

interface FrameSheet {
  label: string;
  says?: string;
  isBesideTheMap?: boolean;
  place?: "sheet" | "underBar" | "page";
  size?: FramePart["size"];
  openSound?: SoundId;
  close: () => void;
  build: (space: FrameSpace) => UiNode;
}

export const useFrameSheet = ({
  label,
  says,
  isBesideTheMap,
  place = "sheet",
  size,
  openSound,
  close,
  build,
}: FrameSheet): void => {
  useFramePart(place, { build, size });
  useMarkFrameOpen(label, says, isBesideTheMap);
  useSheetCloses(close);
  useSheetSounds(openSound);
};

import type { SoundId } from "@/audio/config/registry";
import { useFramePart } from "@/hooks/use-frame-part";
import type { FramePart, FrameSpace } from "@/three/game-ui/frame-places";
import type { UiNode } from "@/three/ui/ui-node";
import { useMarkFrameOpen } from "@/ui/design-system/kit/open-frames";
import { useSheetSounds } from "@/ui/design-system/kit/front-sounds";

interface FrameSheet {
  label: string;
  says?: string;
  isBesideTheMap?: boolean;
  closesOutside?: boolean;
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
  closesOutside = true,
  place = "sheet",
  size,
  openSound,
  close,
  build,
}: FrameSheet): void => {
  useFramePart(place, {
    size,
    build(space) {
      const sheet = build(space);
      if (!sheet.element) return sheet;
      const layer = { modal: false, close, closesOutside: closesOutside && !space.look.phone };
      return { ...sheet, element: { ...sheet.element, layer } };
    },
  });
  useMarkFrameOpen(label, says, isBesideTheMap);
  useSheetSounds(openSound);
};

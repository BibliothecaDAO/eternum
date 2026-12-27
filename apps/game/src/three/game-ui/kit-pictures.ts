import type { UiNode } from "@/three/ui/ui-node";
import type { PictureSize } from "@/three/ui/ui-picture";

type DrawPicture = (node: UiNode, size: PictureSize) => Promise<ImageData>;

let standing: DrawPicture | null = null;
const waiting = new Set<(draw: DrawPicture) => void>();

const whenStanding = (): Promise<DrawPicture> => new Promise((stands) => void waiting.add(stands));

export const kitPictures = {
  stand: (draw: DrawPicture): (() => void) => {
    standing = draw;
    waiting.forEach((stands) => stands(draw));
    waiting.clear();
    return () => {
      if (standing === draw) standing = null;
    };
  },
  draw: async (node: UiNode, size: PictureSize): Promise<ImageData> => {
    const draw = standing ?? (await whenStanding());
    return draw(node, size);
  },
};

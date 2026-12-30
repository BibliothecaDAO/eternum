import { SHARE_CARD } from "@realms-world/identity";

import { kitPictures } from "@/three/game-ui/kit-pictures";
import type { UiNode } from "@/three/ui/ui-node";

export type CardSize = { width: number; height: number };

/**
 * The two cuts a shared card is drawn in, at the size each is exported: wide for X's and Discord's feed (16:9, the size
 * a link unfurls at), tall for a phone's feed and story (4:5). The season's recap and the day's card both draw them.
 */
export const CARD_CUTS = {
  wide: { width: SHARE_CARD.width, height: SHARE_CARD.height },
  tall: { width: 1080, height: 1350 },
} as const satisfies Record<string, CardSize>;
export type CardCut = keyof typeof CARD_CUTS;

const JPEG_QUALITY = 0.9;

const cardImage = async (
  card: UiNode,
  size: CardSize,
  type: "image/png" | "image/jpeg" = "image/png",
): Promise<Blob> => {
  const drawn = await kitPictures.draw(card, size);
  const canvas = Object.assign(document.createElement("canvas"), size);
  canvas.getContext("2d")!.putImageData(drawn, 0, 0);
  return new Promise((made, failed) =>
    canvas.toBlob(
      (image) => (image ? made(image) : failed(new Error("The browser made no image of the card"))),
      type,
      JPEG_QUALITY,
    ),
  );
};

/** The card as a JPEG, the image a shared link unfurls as. */
export const cardJpeg = (card: UiNode, size: CardSize): Promise<Blob> => cardImage(card, size, "image/jpeg");

/** The card's image as a PNG file, the one a device's share sheet hands to the app the player picks. */
export const cardFile = async (card: UiNode, size: CardSize, fileName: string): Promise<File> =>
  new File([await cardImage(card, size)], fileName, { type: "image/png" });

/** Whether this device's share sheet takes an image file: only there is the card offered to share through it. */
export const canShareCardFile = (): boolean =>
  typeof navigator.canShare === "function" &&
  navigator.canShare({ files: [new File([""], "card.png", { type: "image/png" })] });

/** Whether this browser's clipboard takes a PNG: only there is the card offered to copy. */
export const canCopyCard = (): boolean =>
  typeof ClipboardItem !== "undefined" &&
  typeof navigator.clipboard?.write === "function" &&
  ClipboardItem.supports?.("image/png") === true;

export const copyCardImage = (card: File): Promise<void> =>
  navigator.clipboard.write([new ClipboardItem({ [card.type]: card })]);

export const saveFile = (file: File) => {
  const href = URL.createObjectURL(file);
  const link = Object.assign(document.createElement("a"), { href, download: file.name });
  link.click();
  // The save reads the address after the click returns: it is let go once the save has it.
  setTimeout(() => URL.revokeObjectURL(href), 1_000);
};

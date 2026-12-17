import { SHARE_CARD } from "@realms-world/identity";
import { lateLoads } from "@/utils/late-loads";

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

/**
 * A card node made into an image at its own size: a PNG for every way the player sends it, a JPEG where a link's
 * unfurl shows it (lighter, as an unfurl's crawler fetches it). The library is loaded only now, so it is no part of the
 * page until an image is asked for.
 */
const cardImage = async (
  card: HTMLElement,
  size: CardSize,
  type: "image/png" | "image/jpeg" = "image/png",
): Promise<Blob> => {
  const { domToBlob } = await lateLoads.load(() => import("modern-screenshot"));
  return heldStill(card, () => domToBlob(card, { ...cardCapture(size), type, quality: 0.9 }));
};

const GROWN_SIZES = [
  ["width", "min-width"],
  ["height", "min-height"],
  ["inline-size", "min-inline-size"],
  ["block-size", "min-block-size"],
] as const;

export const holdsText = (node: Node): node is HTMLElement =>
  node instanceof HTMLElement &&
  [...node.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim());

const growAroundText = (card: Node) => {
  if (!(card instanceof HTMLElement)) return;
  for (const box of card.querySelectorAll<HTMLElement>("*")) {
    if (!box.textContent?.trim()) continue;
    for (const [size, floor] of GROWN_SIZES) {
      const drawn = box.style.getPropertyValue(size);
      if (!drawn) continue;
      box.style.setProperty(floor, drawn);
      box.style.removeProperty(size);
    }
  }
};

export const cardCapture = ({ width, height }: CardSize) => ({
  width,
  height,
  scale: 1,
  onCloneNode: growAroundText,
});

export const heldStill = async <T>(card: HTMLElement, draw: () => Promise<T>): Promise<T> => {
  card.toggleAttribute("data-still", true);
  try {
    return await draw();
  } finally {
    card.toggleAttribute("data-still", false);
  }
};

/** The card as a JPEG, the image a shared link unfurls as. */
export const cardJpeg = (card: HTMLElement, size: CardSize): Promise<Blob> => cardImage(card, size, "image/jpeg");

/** The card's image saved as a file, where the clipboard takes no PNG: the player adds it to the post themselves. */
export const saveCardImage = async (card: HTMLElement, size: CardSize, fileName: string): Promise<void> =>
  saveFile(new File([await cardImage(card, size)], fileName, { type: "image/png" }));

/** The card's image as a PNG file, the one a device's share sheet hands to the app the player picks. */
export const cardFile = async (card: HTMLElement, size: CardSize, fileName: string): Promise<File> =>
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

/**
 * The card's image put on the clipboard, to paste where the player posts. The image is handed over as it is being made,
 * so the clipboard is asked within the press itself, as Safari requires.
 */
export const copyCardImage = (card: HTMLElement, size: CardSize): Promise<void> =>
  navigator.clipboard.write([new ClipboardItem({ "image/png": cardImage(card, size) })]);

const saveFile = (file: File) => {
  const href = URL.createObjectURL(file);
  const link = Object.assign(document.createElement("a"), { href, download: file.name });
  link.click();
  // The save reads the address after the click returns: it is let go once the save has it.
  setTimeout(() => URL.revokeObjectURL(href), 1_000);
};

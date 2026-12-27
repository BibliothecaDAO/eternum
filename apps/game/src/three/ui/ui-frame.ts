import type { UiPlaced } from "./ui-layout";
import type { UiPaint, UiText } from "./ui-node";
import { tileCut, tileRim } from "./ui-tile-pen";
import { letterSizeOf, textWidth } from "./ui-type";

interface Area {
  left: number;
  right: number;
  top: number;
  foot: number;
}

const LETTER_SHARE = 0.7;
const PICTURE_SHARE = 0.7;
const HAIR = 1;

const isSeen = ({ rendered, fill }: UiPaint): boolean => rendered !== undefined || (fill?.[3] ?? 0) > 0;

const isFrame = ({ node }: UiPlaced): boolean => node.kind === "box" && node.paint !== undefined && isSeen(node.paint);

const cutsItsContent = ({ node }: UiPlaced): boolean =>
  node.kind === "box" && (node.scroll !== undefined || node.clipped === true);

const middleOf = (at: UiPlaced, width: number, height: number, left = (at.width - width) / 2): Area => {
  const top = at.y + (at.height - height) / 2;
  return { left: at.x + left, right: at.x + left + width, top, foot: top + height };
};

const lettersIn = (placed: UiPlaced, { style, align }: UiText): Area => {
  const { lines, width } = placed;
  const across = Math.max(0, ...lines.map((line) => textWidth(line, style)));
  const free = width - across;
  const left = align === "center" ? free / 2 : align === "end" ? free : 0;
  return middleOf(placed, across, (lines.length - 1) * style.line + letterSizeOf(style) * LETTER_SHARE, left);
};

const seenOf = (placed: UiPlaced): Area | null => {
  const { node, width, height } = placed;
  if (node.kind === "text") return node.text === "" || node.color[3] === 0 ? null : lettersIn(placed, node);
  if (node.kind !== "image" || node.fill) return null;
  return middleOf(placed, width * PICTURE_SHARE, height * PICTURE_SHARE);
};

const staysInside = (seen: Area, frame: UiPlaced): boolean => {
  const { x, y, width, height, node } = frame;
  const drawn = node.kind === "box" ? node.paint?.rendered : undefined;
  const rim = drawn ? tileRim(frame, drawn.tile.face) : 0;
  const vertical = Math.min(seen.top - y, y + height - seen.foot);
  const side = drawn ? rim + Math.max(0, tileCut(frame, rim) + rim - vertical) : 0;
  return (
    seen.left >= x + side - HAIR &&
    seen.right <= x + width - side + HAIR &&
    seen.top >= y + rim - HAIR &&
    seen.foot <= y + height - rim + HAIR
  );
};

const fileOf = (url: string): string => url.split("/").at(-1)!;

const nameOf = ({ node, width, height }: UiPlaced): string => {
  if (node.kind === "text") return node.text;
  if (node.kind === "image") return fileOf(node.url);
  const drawn = node.kind === "box" ? node.paint?.rendered : undefined;
  return drawn ? fileOf(drawn.url) : `a plain ground of ${Math.round(width)} by ${Math.round(height)}`;
};

export const overTheirFrame = (placed: UiPlaced, frame: UiPlaced | null = null): string[] => {
  if (placed.node.silent) return [];
  const seen = frame && seenOf(placed);
  if (seen) return staysInside(seen, frame) ? [] : [`${nameOf(placed)} over ${nameOf(frame)}`];
  const around = cutsItsContent(placed) ? null : isFrame(placed) ? placed : frame;
  return placed.children.flatMap((child) => overTheirFrame(child, around));
};

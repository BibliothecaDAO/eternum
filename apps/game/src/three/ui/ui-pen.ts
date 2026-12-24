import { slack, type UiPlaced } from "./ui-layout";
import type { UiImage, UiText, UiTextStyle } from "./ui-node";
import { fontOf, lettersOf, textWidth } from "./ui-type";
import type { UiClip, UiPainter } from "./ui-view";

interface PlacedText extends UiPlaced {
  node: UiText;
}

interface PictureCut {
  width: number;
  height: number;
  radius: number;
  cut: number;
  covers: boolean;
  across: number;
  down: number;
}

const MIDDLE = [0.5, 0.5] as const;

export function drawText(painter: UiPainter, { node, x, width, lines }: PlacedText, y: number, clip: UiClip): void {
  lines.forEach((line, index) => {
    const inset = node.align ? slack(node.align, width - textWidth(line, node.style)) : 0;
    painter.line(x + inset, y + index * node.style.line, line, node, clip);
  });
}

export function writeLine(
  pen: CanvasRenderingContext2D,
  line: string,
  style: UiTextStyle,
  ratio: number,
  left: number,
  top: number,
): void {
  pen.font = fontOf(style, ratio);
  pen.textBaseline = "alphabetic";
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText(line);
  const baseline = top + Math.round((Math.ceil(style.line * ratio) - up - down) / 2 + up);
  if (!style.spacing) return pen.fillText(line, left, baseline);
  const letters = lettersOf(line);
  letters.forEach((letter, index) => {
    const before = textWidth(letters.slice(0, index).join(""), style) * ratio;
    pen.fillText(letter, left + before, baseline);
  });
}

export function cutOf(node: UiImage, ratio: number): PictureCut {
  const radius = Math.min(node.radius ?? 0, node.width / 2) * ratio;
  const cut = (node.cut ?? 0) * ratio;
  const [across, down] = node.focus ?? MIDDLE;
  return {
    width: Math.round(node.width * ratio),
    height: Math.round(node.height * ratio),
    radius,
    cut,
    covers: node.fill === true || node.focus !== undefined || radius > 0 || cut > 0,
    across,
    down,
  };
}

export function drawPicture(
  pen: CanvasRenderingContext2D,
  picture: HTMLImageElement,
  { width, height, radius, cut, covers, across, down }: PictureCut,
): void {
  if (radius > 0) {
    pen.beginPath();
    pen.roundRect(0, 0, width, height, radius);
    pen.clip();
  }
  if (cut > 0) {
    cutCorners(pen, width, height, cut);
    pen.clip();
  }
  const fit = covers ? Math.max : Math.min;
  const scale = fit(width / picture.naturalWidth, height / picture.naturalHeight);
  const [drawnWidth, drawnHeight] = [picture.naturalWidth * scale, picture.naturalHeight * scale];
  pen.imageSmoothingQuality = "high";
  pen.drawImage(picture, (width - drawnWidth) * across, (height - drawnHeight) * down, drawnWidth, drawnHeight);
}

function cutCorners(pen: CanvasRenderingContext2D, width: number, height: number, cut: number): void {
  pen.beginPath();
  pen.moveTo(cut, 0);
  pen.lineTo(width - cut, 0);
  pen.lineTo(width, cut);
  pen.lineTo(width, height - cut);
  pen.lineTo(width - cut, height);
  pen.lineTo(cut, height);
  pen.lineTo(0, height - cut);
  pen.lineTo(0, cut);
  pen.closePath();
}

import { slack, type UiPlaced } from "./ui-layout";
import type { UiImage, UiText, UiTextStyle } from "./ui-node";
import { fontOf, lettersOf, textWidth } from "./ui-type";
import type { UiClip, UiPainter } from "./ui-view";

interface PlacedText extends UiPlaced {
  node: UiText;
}

interface PictureCut {
  cut: NonNullable<UiImage["cut"]>;
  width: number;
  height: number;
  radius: number;
  covers: boolean;
  across: number;
  down: number;
  fadesFrom: number;
}

const MIDDLE = [0.5, 0.5] as const;
const WHOLE_PICTURE = [0, 0, 1, 1] as const;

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
  const [across, down] = node.focus ?? MIDDLE;
  return {
    width: Math.round(node.width * ratio),
    height: Math.round(node.height * ratio),
    radius,
    covers: node.fill === true || node.focus !== undefined || radius > 0,
    across,
    down,
    fadesFrom: node.fadesFrom ?? 1,
    cut: node.cut ?? WHOLE_PICTURE,
  };
}

export function drawPicture(
  pen: CanvasRenderingContext2D,
  picture: HTMLImageElement,
  { width, height, radius, covers, across, down, fadesFrom, cut }: PictureCut,
): void {
  if (radius > 0) {
    pen.beginPath();
    pen.roundRect(0, 0, width, height, radius);
    pen.clip();
  }
  const fit = covers ? Math.max : Math.min;
  const [left, top, wide, tall] = cut;
  const [cutWidth, cutHeight] = [wide * picture.naturalWidth, tall * picture.naturalHeight];
  const scale = fit(width / cutWidth, height / cutHeight);
  const [drawnWidth, drawnHeight] = [cutWidth * scale, cutHeight * scale];
  const [x, y] = [(width - drawnWidth) * across, (height - drawnHeight) * down];
  pen.beginPath();
  pen.rect(x, y, drawnWidth, drawnHeight);
  pen.clip();
  pen.imageSmoothingQuality = "high";
  pen.drawImage(
    picture,
    x - left * picture.naturalWidth * scale,
    y - top * picture.naturalHeight * scale,
    picture.naturalWidth * scale,
    picture.naturalHeight * scale,
  );
  if (fadesFrom < 1) fadeToFoot(pen, width, height, fadesFrom);
}

function fadeToFoot(pen: CanvasRenderingContext2D, width: number, height: number, from: number): void {
  const veil = pen.createLinearGradient(0, height * from, 0, height);
  veil.addColorStop(0, "rgba(0, 0, 0, 1)");
  veil.addColorStop(1, "rgba(0, 0, 0, 0)");
  pen.globalCompositeOperation = "destination-in";
  pen.fillStyle = veil;
  pen.fillRect(0, 0, width, height);
}

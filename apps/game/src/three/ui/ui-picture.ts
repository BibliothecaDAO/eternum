import { UiLayout, type UiPlaced } from "./ui-layout";
import {
  column,
  fainter,
  type UiColor,
  type UiImage,
  type UiNode,
  type UiPaint,
  type UiRing,
  type UiText,
} from "./ui-node";
import { cutOf, drawPicture, drawText, writeLine } from "./ui-pen";
import { fontOf, forgetTextMeasures, textWidth } from "./ui-type";
import { overlap, type UiClip, type UiPainter } from "./ui-view";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const CLEAR: UiColor = [0, 0, 0, 0];
const SHADOW: UiColor = [0, 0, 0, 0.45];
const FULL_TURN = Math.PI * 2;
const TOP = -Math.PI / 2;

const cssOf = ([red, green, blue, alpha]: UiColor): string =>
  `rgba(${[red, green, blue].map((channel) => Math.round(channel * 255)).join(",")},${alpha})`;

class UiPicturePainter implements UiPainter {
  constructor(
    private readonly pen: CanvasRenderingContext2D,
    private readonly pictures: ReadonlyMap<string, HTMLImageElement>,
  ) {}

  moved(): void {
    throw new Error("A picture file draws no moving view");
  }

  plate(x: number, y: number, width: number, height: number, paint: UiPaint, clip: UiClip): void {
    if (paint.tile || paint.disc) throw new Error("A picture file draws no plate of a skin");
    if (paint.hexagon) throw new Error("A picture file draws no hexagon");
    if (paint.borderDash) throw new Error("A picture file draws no dashed border");
    const { border = CLEAR, borderWidth = 0, shadow, glow } = paint;
    const box = snapped(x, y, width, height);
    const radius = Math.min(paint.radius ?? 0, width / 2, height / 2);
    this.inside(clip, () => {
      if (shadow) this.fade({ ...grown(box, shadow), y: box.y - shadow / 2 }, radius + shadow / 2, shadow, SHADOW);
      if (glow) this.fade(grown(box, glow.radius), radius + glow.radius, glow.radius, glow.color);
      if (paint.fill) {
        this.pen.fillStyle = this.faceOf(paint, paint.fill, box);
        this.shape(box, radius);
        this.pen.fill();
      }
      if (borderWidth === 0 || border[3] === 0) return;
      this.pen.fillStyle = cssOf(border);
      this.shape(box, radius);
      this.outline(grown(box, -borderWidth), Math.max(0, radius - borderWidth));
      this.pen.fill("evenodd");
    });
  }

  ring(x: number, y: number, { width, thickness, share, color, track }: UiRing, clip: UiClip): void {
    const middle = width / 2;
    const reached = TOP + FULL_TURN * share;
    this.inside(clip, () => {
      this.pen.lineWidth = thickness;
      for (const [from, to, ink] of [
        [reached, TOP + FULL_TURN, track],
        [TOP, reached, color],
      ] as const) {
        this.pen.strokeStyle = cssOf(ink);
        this.pen.beginPath();
        this.pen.arc(Math.round(x) + middle, Math.round(y) + middle, middle - thickness / 2, from, to);
        this.pen.stroke();
      }
    });
  }

  line(x: number, y: number, line: string, { style, color }: UiText, clip: UiClip): void {
    const [left, top] = [Math.round(x), Math.round(y)];
    this.inside(clip, () => {
      for (const { color: light, radius, x: right = 0, y: down = 0 } of style.glow ?? []) {
        const away = left + Math.ceil(textWidth(line, style)) + 2 * radius;
        this.pen.shadowColor = cssOf(fainter(light, color[3]));
        this.pen.shadowBlur = radius;
        this.pen.shadowOffsetX = away + right;
        this.pen.shadowOffsetY = down;
        this.pen.fillStyle = "#ffffff";
        writeLine(this.pen, line, style, 1, left - away, top);
      }
      this.pen.shadowColor = "transparent";
      this.pen.fillStyle = cssOf(color);
      writeLine(this.pen, line, style, 1, left, top);
    });
  }

  image(x: number, y: number, node: UiImage, clip: UiClip): void {
    if (node.grey) throw new Error("A picture file draws no grey image");
    if (node.fadesFrom !== undefined) throw new Error("A picture file fades no image");
    const picture = this.pictures.get(node.url);
    if (!picture) throw new Error(`A picture file is drawn before ${node.url} is loaded`);
    const cut = cutOf(node, 1);
    this.inside(clip, () => {
      this.pen.globalAlpha = node.opacity ?? 1;
      this.pen.translate(Math.round(x), Math.round(y));
      this.pen.beginPath();
      this.pen.rect(0, 0, cut.width, cut.height);
      this.pen.clip();
      drawPicture(this.pen, picture, cut);
    });
  }

  private inside({ left, top, right, bottom, radius }: UiClip, draw: () => void): void {
    if (radius) throw new Error("A picture file cuts no round corners");
    this.pen.save();
    this.pen.beginPath();
    this.pen.rect(left, top, right - left, bottom - top);
    this.pen.clip();
    draw();
    this.pen.restore();
  }

  private shape(box: Box, radius: number): void {
    this.pen.beginPath();
    this.outline(box, radius);
  }

  private outline({ x, y, width, height }: Box, radius: number): void {
    this.pen.roundRect(x, y, width, height, radius);
  }

  private faceOf(
    { fillTo, fillVia, fillAcross, fillRound }: UiPaint,
    fill: UiColor,
    { x, y, width, height }: Box,
  ): string | CanvasGradient {
    if (fillRound) {
      const { color, at, reach } = fillRound;
      const [heartX, heartY] = [x + width * at[0], y + height * at[1]];
      const [farX, farY] = [Math.max(at[0], 1 - at[0]) * width, Math.max(at[1], 1 - at[1]) * height];
      const light = this.pen.createRadialGradient(heartX, heartY, 0, heartX, heartY, Math.hypot(farX, farY) * reach);
      light.addColorStop(0, cssOf(color));
      light.addColorStop(1, cssOf(fill));
      return light;
    }
    if (!fillTo) return cssOf(fill);
    const face = this.pen.createLinearGradient(x, y, fillAcross ? x + width : x, fillAcross ? y : y + height);
    face.addColorStop(0, cssOf(fill));
    if (fillVia) {
      const [red, green, blue] = fillVia.color;
      face.addColorStop(fillVia.at, cssOf([red, green, blue, fill[3] + (fillTo[3] - fill[3]) * fillVia.at]));
    }
    face.addColorStop(1, cssOf(fillTo));
    return face;
  }

  private fade(box: Box, radius: number, soft: number, color: UiColor): void {
    const steps = Math.ceil(soft);
    let laid = 0;
    for (let step = 1; step <= steps; step += 1) {
      const depth = ((step - 0.5) / steps) * soft;
      const wanted = color[3] * (step === steps ? 1 : (depth / soft) ** 2);
      this.pen.fillStyle = cssOf([color[0], color[1], color[2], (wanted - laid) / Math.max(1 - laid, 0.001)]);
      this.shape(grown(box, -depth), Math.max(0, radius - depth));
      this.pen.fill();
      laid = wanted;
    }
  }
}

export async function pictureOf(
  node: UiNode,
  { width, height }: { width: number; height: number },
  type: "image/png" | "image/jpeg" = "image/png",
): Promise<Blob> {
  await loadFonts(place(node, width, height));
  const placed = place(node, width, height);
  const pictures = await loadPictures(placed);
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("This browser gives no canvas to draw a picture file on");
  drawStill(new UiPicturePainter(pen, pictures), placed, { left: 0, top: 0, right: width, bottom: height });
  return new Promise((made, failed) =>
    canvas.toBlob((blob) => (blob ? made(blob) : failed(new Error("The picture file could not be made"))), type, 0.9),
  );
}

const place = (node: UiNode, width: number, height: number): UiPlaced =>
  new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(node, 0, 0, width, height);

const everyNode = (placed: UiPlaced): UiNode[] => [placed.node, ...placed.children.flatMap(everyNode)];

async function loadFonts(placed: UiPlaced): Promise<void> {
  const fonts = new Set(everyNode(placed).flatMap((node) => (node.kind === "text" ? [fontOf(node.style)] : [])));
  await Promise.all([...fonts].map((font) => document.fonts.load(font)));
  forgetTextMeasures();
}

async function loadPictures(placed: UiPlaced): Promise<Map<string, HTMLImageElement>> {
  const urls = new Set(everyNode(placed).flatMap((node) => (node.kind === "image" ? [node.url] : [])));
  const loads = [...urls].map(async (url) => {
    const picture = Object.assign(new Image(), { src: url });
    await picture.decode();
    return [url, picture] as const;
  });
  return new Map(await Promise.all(loads));
}

function drawStill(painter: UiPainter, placed: UiPlaced, clip: UiClip): void {
  const { node, x, y, width, height } = placed;
  if (node.kind === "input" || node.kind === "slider") throw new Error(`A picture file draws no ${node.kind}`);
  if (node.kind === "text") return drawText(painter, { ...placed, node }, y, clip);
  if (node.kind === "image") return painter.image(x, y, node.fill ? { ...node, width, height } : node, clip);
  if (node.kind === "ring") return painter.ring(x, y, node, clip);
  if (node.kind === "box" && node.view) return painter.moved({ x, y, scale: 1 }, () => {});
  if (node.kind === "box" && node.paint) painter.plate(x, y, width, height, node.paint, clip);
  const inside =
    node.kind === "box" && (node.scroll || node.clipped)
      ? overlap(clip, { left: x, top: y, right: x + width, bottom: y + height, radius: node.paint?.radius })
      : clip;
  for (const child of placed.children) drawStill(painter, child, inside);
}

const snapped = (x: number, y: number, width: number, height: number): Box => {
  const [left, top] = [Math.round(x), Math.round(y)];
  return { x: left, y: top, width: Math.round(x + width) - left, height: Math.round(y + height) - top };
};

const grown = ({ x, y, width, height }: Box, by: number): Box => ({
  x: x - by,
  y: y - by,
  width: Math.max(0, width + by * 2),
  height: Math.max(0, height + by * 2),
});

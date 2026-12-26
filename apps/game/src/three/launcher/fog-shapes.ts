import { DataTexture, LinearFilter } from "three";

import type { FogBox } from "./gate-fog";

type Pen = CanvasRenderingContext2D;
type Spot = readonly number[];

interface Sheet extends FogBox {
  pixels: number;
  soft: readonly [near: number, far: number];
}

const drawnSoft = (width: number, height: number, blur: number, draw: (pen: Pen) => void): Uint8ClampedArray => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d")!;
  pen.filter = `blur(${blur}px)`;
  pen.fillStyle = "#fff";
  draw(pen);
  return pen.getImageData(0, 0, width, height).data;
};

const fogShape = ({ wide, tall, pixels, soft }: Sheet, draw: (pen: Pen) => void): DataTexture => {
  const height = Math.round((pixels * tall) / wide);
  const scale = pixels / wide;
  const inSheet = (pen: Pen) => {
    pen.translate(pixels / 2, height / 2);
    pen.scale(scale, -scale);
    draw(pen);
  };
  const [near, far] = soft.map((blur) => drawnSoft(pixels, height, blur, inSheet)) as [
    Uint8ClampedArray,
    Uint8ClampedArray,
  ];
  const spots = new Uint8Array(pixels * height * 4);
  for (let line = 0; line < height; line += 1)
    for (let column = 0; column < pixels; column += 1) {
      const from = (line * pixels + column) * 4 + 3;
      const to = ((height - 1 - line) * pixels + column) * 4;
      spots.set([near[from]!, far[from]!, 0, 255], to);
    }
  const shape = new DataTexture(spots, pixels, height);
  shape.minFilter = shape.magFilter = LinearFilter;
  shape.needsUpdate = true;
  return shape;
};

const fillThrough = (pen: Pen, outlines: readonly (readonly Spot[])[]): void => {
  pen.beginPath();
  for (const outline of outlines) {
    outline.forEach(([x, y], at) => (at === 0 ? pen.moveTo(x!, y!) : pen.lineTo(x!, y!)));
    pen.closePath();
  }
  pen.fill();
};

export const fogInOutlines = (box: FogBox, outlines: readonly (readonly Spot[])[]): DataTexture =>
  fogShape({ ...box, pixels: 512, soft: [11, 40] }, (pen) => fillThrough(pen, outlines));

const POOL_STEPS = 24;

export const fogPooledTo = (box: FogBox, level: number): DataTexture => {
  const top = Array.from({ length: POOL_STEPS + 1 }, (_, at) => {
    const x = -0.8 + (1.6 * at) / POOL_STEPS;
    return [x, Math.max(-0.92 + Math.abs(x) * 0.577, level - 0.07 * Math.cos(at * 0.9))];
  });
  return fogShape({ ...box, pixels: 256, soft: [9, 26] }, (pen) =>
    fillThrough(pen, [[...top, [0.8, -0.44], [0, -0.92], [-0.8, -0.44]]]),
  );
};

export const fogBank = (box: FogBox): DataTexture =>
  fogShape({ ...box, pixels: 256, soft: [13, 26] }, (pen) => {
    pen.beginPath();
    pen.ellipse(0, 0, box.wide * 0.34, box.tall * 0.26, 0, 0, Math.PI * 2);
    pen.fill();
  });

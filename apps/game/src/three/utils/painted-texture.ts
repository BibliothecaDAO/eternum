import { CanvasTexture } from "three";

export interface PaintedTexture {
  readonly texture: CanvasTexture;
  readonly context: CanvasRenderingContext2D;
}

export function createPaintedTexture(width: number, height: number, name: string): PaintedTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error(`${name} canvas is unavailable`);
  const texture = new CanvasTexture(canvas);
  texture.name = name;
  return { texture, context };
}

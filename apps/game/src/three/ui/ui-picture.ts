import { PerspectiveCamera, RenderTarget, Scene } from "three";

import { type PictureReader, readPicture } from "@/three/utils/read-picture";
import { LETTERS_OF_EVERY_FACE } from "@/tokens";

import type { UiAtlasRenderer } from "./ui-atlas";
import { UiCanvas } from "./ui-canvas";
import { UiLayout, type UiPlaced } from "./ui-layout";
import { column, type UiNode } from "./ui-node";
import { drawText } from "./ui-pen";
import { faceOfLetters, forgetTextMeasures } from "./ui-type";
import type { UiClip, UiPainter } from "./ui-view";

export interface PictureSize {
  width: number;
  height: number;
}

export interface PictureRenderer extends UiAtlasRenderer, PictureReader {
  autoClear: boolean;
  setRenderTarget(target: RenderTarget | null): void;
  render(scene: Scene, camera: PerspectiveCamera): void;
}

export const drawUiPicture = async (renderer: PictureRenderer, node: UiNode, size: PictureSize): Promise<ImageData> => {
  const placed = await placeStill(node, size);
  const canvas = new UiCanvas(renderer, () => {});
  const target = new RenderTarget(size.width, size.height, { depthBuffer: false });
  try {
    canvas.resize({ ...size, ratio: 1, sceneRatio: 1, origin: [0, 0] });
    await paintWhole(canvas, placed);
    renderInto(renderer, target, canvas);
    return new ImageData(await readPicture(renderer, target), size.width, size.height);
  } finally {
    canvas.dispose();
    target.dispose();
  }
};

export const placeStill = async (node: UiNode, { width, height }: PictureSize): Promise<UiPlaced> => {
  await loadLetters(node);
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  return layout.place(node, 0, 0, width, height);
};

const loadLetters = async (node: UiNode): Promise<void> => {
  const faces = new Set(facesOf(node));
  await Promise.all([...faces].map((face) => document.fonts.load(face, LETTERS_OF_EVERY_FACE)));
  forgetTextMeasures();
};

const facesOf = (node: UiNode): string[] => {
  if (node.kind === "text") return [faceOfLetters(node.style)];
  return node.kind === "box" ? node.children.flatMap(facesOf) : [];
};

const paintWhole = async (canvas: UiCanvas, placed: UiPlaced): Promise<void> => {
  const { width, height } = placed;
  const paint = () =>
    canvas.paint((painter) => drawStill(painter, placed, { left: 0, top: 0, right: width, bottom: height }));
  paint();
  while (canvas.awaitsPictures) {
    if (!(await canvas.picturesArrived())) throw new Error("A picture drawn by the kit waited too long for its art");
    paint();
  }
};

const drawStill = (painter: UiPainter, placed: UiPlaced, clip: UiClip): void => {
  const { node, x, y, width, height, children } = placed;
  if (node.kind === "text") return drawText(painter, { ...placed, node }, y, clip);
  if (node.kind === "image") return painter.image(x, y, node, clip);
  if (node.kind === "box" && node.paint) painter.plate(x, y, width, height, node.paint, clip);
  for (const child of children) drawStill(painter, child, clip);
};

const renderInto = (renderer: PictureRenderer, target: RenderTarget, canvas: UiCanvas): void => {
  const scene = new Scene();
  scene.add(canvas.mesh);
  const { autoClear } = renderer;
  renderer.autoClear = true;
  renderer.setRenderTarget(target);
  try {
    renderer.render(scene, new PerspectiveCamera());
  } finally {
    renderer.setRenderTarget(null);
    renderer.autoClear = autoClear;
  }
};

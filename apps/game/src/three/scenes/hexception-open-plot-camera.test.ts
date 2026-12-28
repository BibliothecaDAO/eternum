// @vitest-environment jsdom
import { BUILDINGS_CENTER } from "@bibliothecadao/types";
import { PerspectiveCamera } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setWorldOrigin } from "../world-origin";
import { localHexPosition } from "./hexception-layout";

const { default: HexceptionScene } = await import("./hexception");

const [COL, ROW] = BUILDINGS_CENTER;

beforeEach(() => {
  const canvas = document.createElement("canvas");
  canvas.id = "main-canvas";
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: innerWidth, height: innerHeight }) as DOMRect;
  document.body.append(canvas);
});
afterEach(() => {
  document.body.replaceChildren();
  setWorldOrigin({ col: 0, row: 0 });
});

const boardSeenFromAbove = () => {
  const { x, z } = localHexPosition({ col: COL, row: ROW });
  const camera = new PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 100);
  camera.position.set(x, 10, z + 0.01);
  camera.lookAt(x, 0, z);
  camera.updateMatrixWorld();
  const centred = vi.fn();
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    camera,
    isEntered: true,
    interactiveHexManager: { surfacePosition: localHexPosition },
    openPlotMark: { setPosition: () => {}, resetPosition: () => {} },
    centerOnOpenMap: centred,
  });
  return { centred, open: (innerCol: number, innerRow: number) => scene.markOpenPlot({ innerCol, innerRow }) };
};

it("moves the board for a plot out of sight alone, wherever the Realm stands on the map", async () => {
  setWorldOrigin({ col: 5_000, row: 1_200 });
  const { centred, open } = boardSeenFromAbove();
  open(COL + 1, ROW);
  open(COL + 30, ROW);
  await vi.waitFor(() => expect(centred).toHaveBeenCalled());
  expect(centred.mock.calls).toEqual([[localHexPosition({ col: COL + 30, row: ROW })]]);
});

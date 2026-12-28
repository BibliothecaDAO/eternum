import { type Camera, Vector3 } from "three";
import type { HexPosition } from "@bibliothecadao/types";
import { HEX_HORIZONTAL_SPACING } from "./hex-lattice";
import { getWorldPositionForHex } from "./utils";

const EAST_EDGE = new Vector3(HEX_HORIZONTAL_SPACING / 2, 0, 0);

const mapCanvasRect = (): DOMRect => {
  const canvas = document.getElementById("main-canvas");
  if (!canvas) throw new Error("Map canvas is missing");
  return canvas.getBoundingClientRect();
};

const toPagePoint = (world: Vector3, camera: Camera, rect: DOMRect): { x: number; y: number } => {
  const point = world.project(camera);
  return { x: rect.left + ((point.x + 1) * rect.width) / 2, y: rect.top + ((1 - point.y) * rect.height) / 2 };
};

export function projectPointToScreen(point: Vector3, camera: Camera): { x: number; y: number } {
  return toPagePoint(point.clone(), camera, mapCanvasRect());
}

export function projectHexToScreen(hex: HexPosition, camera: Camera): { x: number; y: number } {
  return projectPointToScreen(getWorldPositionForHex(hex), camera);
}

export function projectHexEastEdgeToScreen(hex: HexPosition, camera: Camera): { x: number; y: number } {
  return toPagePoint(getWorldPositionForHex(hex).add(EAST_EDGE), camera, mapCanvasRect());
}

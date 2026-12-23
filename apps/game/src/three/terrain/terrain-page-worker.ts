/// <reference lib="webworker" />

import type { HexPosition } from "@bibliothecadao/types";
import { setWorldOrigin } from "../world-origin";
import { prepareTerrainPage } from "./terrain-page-builder";
import { buildTerrainFogMask, type TerrainFogMask } from "./terrain-fog-mask";
import {
  getTerrainBorderBufferViews,
  getTerrainGeometryBufferViews,
  type PreparedTerrainPage,
  type TerrainGeometryBuffers,
  type TerrainPageRequest,
  type TerrainPropInstance,
  type TerrainShroudInstance,
} from "./terrain-types";

type TerrainPageWorkerRequest =
  | { id: number; kind: "fog-mask"; instances: TerrainShroudInstance[] }
  | { id: number; kind: "terrain-page"; origin: HexPosition; request: TerrainPageRequest };

export interface TerrainPageWorkerResponse {
  error?: string;
  fogMask?: TerrainFogMask | null;
  id: number;
  kind: TerrainPageWorkerRequest["kind"] | "terrain-props";
  page?: PreparedTerrainPage;
  props?: readonly TerrainPropInstance[];
}

const PROPS_PER_MESSAGE = 250;

self.onmessage = (event: MessageEvent<TerrainPageWorkerRequest>) => {
  try {
    if (event.data.kind === "fog-mask") {
      const fogMask = buildTerrainFogMask(event.data.instances);
      const response: TerrainPageWorkerResponse = { fogMask, id: event.data.id, kind: "fog-mask" };
      self.postMessage(response, fogMask ? [fogMask.data.buffer as ArrayBuffer] : []);
      return;
    }
    setWorldOrigin(event.data.origin);
    const page = prepareTerrainPage(event.data.request);
    postPage(event.data.id, page);
  } catch (error) {
    const response: TerrainPageWorkerResponse = {
      error: error instanceof Error ? error.message : String(error),
      id: event.data.id,
      kind: event.data.kind,
    };
    self.postMessage(response);
  }
};

function postPage(id: number, page: PreparedTerrainPage): void {
  const { propInstances } = page;
  for (let from = 0; from < propInstances.length; from += PROPS_PER_MESSAGE) {
    const props = propInstances.slice(from, from + PROPS_PER_MESSAGE);
    self.postMessage({ id, kind: "terrain-props", props } satisfies TerrainPageWorkerResponse);
  }
  const response: TerrainPageWorkerResponse = { id, kind: "terrain-page", page: { ...page, propInstances: [] } };
  self.postMessage(response, collectTransferables(page));
}

function collectTransferables(page: PreparedTerrainPage): Transferable[] {
  return [
    ...collectGeometryTransferables(page.buffers),
    ...(page.waterBuffers ? collectGeometryTransferables(page.waterBuffers) : []),
    ...(page.basaltInstances ? [page.basaltInstances.buffer as ArrayBuffer] : []),
    ...(page.riftInstances ? [page.riftInstances.buffer as ArrayBuffer] : []),
    ...(page.borderBuffers
      ? getTerrainBorderBufferViews(page.borderBuffers).map((buffer) => buffer.buffer as ArrayBuffer)
      : []),
  ];
}

function collectGeometryTransferables(buffers: TerrainGeometryBuffers): Transferable[] {
  return getTerrainGeometryBufferViews(buffers).map((buffer) => buffer.buffer as ArrayBuffer);
}

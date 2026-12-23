/// <reference lib="webworker" />

import { setWorldOrigin } from "../world-origin";
import { GroundKeeper, type GroundAsked } from "./kept-ground";
import { prepareTerrainPage } from "./terrain-page-builder";
import { buildTerrainFogMask, type TerrainFogMask } from "./terrain-fog-mask";
import {
  getTerrainBorderBufferViews,
  getTerrainGeometryBufferViews,
  type PreparedTerrainPage,
  type TerrainGeometryBuffers,
  type TerrainPropInstance,
  type TerrainShroudInstance,
} from "./terrain-types";

type TerrainPageWorkerRequest =
  | { id: number; kind: "fog-mask"; instances: TerrainShroudInstance[] }
  | ({ id: number; kind: "terrain-page"; isKept: boolean } & GroundAsked);

export type TerrainPageWorkerMessage = TerrainPageWorkerRequest | { kind: "leave" };

export interface TerrainPageWorkerResponse {
  error?: string;
  fogMask?: TerrainFogMask | null;
  id: number;
  kind: TerrainPageWorkerRequest["kind"] | "terrain-props";
  page?: PreparedTerrainPage;
  props?: readonly TerrainPropInstance[];
}

const PROPS_PER_MESSAGE = 250;

const ground = new GroundKeeper(import.meta.env.DEV ? null : self.location.pathname);

self.onmessage = (event: MessageEvent<TerrainPageWorkerMessage>) => {
  if (event.data.kind === "leave") return void ground.settled().then(() => self.close());
  const { id, kind } = event.data;
  const refuse = (error: unknown) => {
    const response: TerrainPageWorkerResponse = {
      error: error instanceof Error ? error.message : String(error),
      id,
      kind,
    };
    self.postMessage(response);
  };
  try {
    if (event.data.kind === "fog-mask") {
      const fogMask = buildTerrainFogMask(event.data.instances);
      const response: TerrainPageWorkerResponse = { fogMask, id: event.data.id, kind: "fog-mask" };
      self.postMessage(response, fogMask ? [fogMask.data.buffer as ArrayBuffer] : []);
      return;
    }
    const asked = event.data;
    if (!asked.isKept) return postPage(id, workOutPage(asked));
    ground
      .keptOrWorkedOut(asked, () => workOutPage(asked))
      .then((page) => postPage(id, page))
      .catch(refuse);
  } catch (error) {
    refuse(error);
  }
};

function workOutPage({ origin, request }: GroundAsked): PreparedTerrainPage {
  setWorldOrigin(origin);
  return prepareTerrainPage(request);
}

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

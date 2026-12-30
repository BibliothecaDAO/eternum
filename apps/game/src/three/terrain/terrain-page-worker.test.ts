import { afterEach, describe, expect, it, vi } from "vitest";
const worker = vi.hoisted(() => {
  const worker: { onmessage?: (event: MessageEvent) => void; postMessage: ReturnType<typeof vi.fn> } = {
    postMessage: vi.fn(),
  };
  vi.stubGlobal("self", worker);
  return worker;
});
import { nonEmpty } from "@/testing/non-empty";
import { setWorldOrigin } from "../world-origin";
import "./terrain-page-worker";
import { prepareTerrainPage } from "./terrain-page-builder";
import type { TerrainPageWorkerResponse } from "./terrain-page-worker";
import { TerrainPageWorkerClient } from "./terrain-page-worker-client";
import type { TerrainPageRequest } from "./terrain-types";
import { createAllBiomesTerrainRequest } from "./verification/terrain-verification-fixtures";

// A Frontier site sits about 2^31 hexes from the map centre, far outside the reach of origin (0, 0).
const FRONTIER_ORIGIN = { col: -1315412352, row: -1315406720 };

const shiftedRequest = (request: TerrainPageRequest, by: { col: number; row: number }): TerrainPageRequest => ({
  ...request,
  cells: request.cells.map((cell) => ({ ...cell, col: cell.col + by.col, row: cell.row + by.row })),
});

describe("terrain page worker", () => {
  afterEach(() => {
    worker.postMessage.mockClear();
    setWorldOrigin({ col: 0, row: 0 });
  });

  it("builds a Frontier page around the caller's origin, not its own", () => {
    setWorldOrigin({ col: 0, row: 0 });

    worker.onmessage!({
      data: {
        id: 1,
        kind: "terrain-page",
        origin: FRONTIER_ORIGIN,
        request: shiftedRequest(createAllBiomesTerrainRequest(), FRONTIER_ORIGIN),
      },
    } as MessageEvent);

    const responses = worker.postMessage.mock.calls.map(([response]) => response as TerrainPageWorkerResponse);
    expect(nonEmpty(responses).map(({ error }) => error)).toEqual(responses.map(() => undefined));
    const { boxMin, boxMax } = responses.at(-1)!.page!.buffers.bounds;
    expect(Math.max(...boxMax.map(Math.abs), ...boxMin.map(Math.abs))).toBeLessThan(200);
  });

  it("hands the page back whole, whatever stands on it", async () => {
    setWorldOrigin({ col: 0, row: 0 });
    const request = createAllBiomesTerrainRequest();
    const told: ((event: MessageEvent) => void)[] = [];
    vi.stubGlobal(
      "Worker",
      class {
        addEventListener = (kind: string, tell: (event: MessageEvent) => void) => {
          if (kind === "message") told.push(tell);
        };
        postMessage = (data: unknown) => worker.onmessage!({ data } as MessageEvent);
      },
    );
    worker.postMessage.mockImplementation((data) => told.forEach((tell) => tell({ data } as MessageEvent)));
    const page = await new TerrainPageWorkerClient().prepare(request);
    expect(page.propInstances.length).toBeGreaterThan(0);
    expect(page.propInstances).toEqual(prepareTerrainPage(request).propInstances);
  });
});

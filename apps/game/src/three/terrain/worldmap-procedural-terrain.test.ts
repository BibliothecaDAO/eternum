import { buildWorldmapTerrainPageRequests } from "@/testing/worldmap-page-requests";
import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType, StructureType } from "@bibliothecadao/types";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FrameBudgetWorkLane, FrameBudgetWorkScheduler } from "../frame-budget-work-queue";
import { terrainHexToWorld } from "./terrain-coordinates";
import { ProceduralTerrain } from "./procedural-terrain";
import { prepareTerrainPage } from "./terrain-page-builder";
import type { PreparedTerrainPage } from "./terrain-types";
import { createTerrainPropCatalogFixture } from "./verification/terrain-prop-catalog-fixture";
import { WorldmapProceduralTerrain, type TerrainPresentationEvent } from "./worldmap-procedural-terrain";

vi.mock("./terrain-prop-asset-cache", () => ({
  loadTerrainPropCatalog: () => Promise.resolve({ scene: createTerrainPropCatalogFixture() }),
}));

describe("WorldmapProceduralTerrain", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reveals Surface hexes only while an army is selected and keeps the Deep grid", () => {
    const rest = vi.spyOn(ProceduralTerrain.prototype, "setGridAtRest");
    const focus = vi.spyOn(ProceduralTerrain.prototype, "setGridFocus");
    const terrain = new WorldmapProceduralTerrain();
    const cursor = { x: 8, z: 3 };
    const army = { x: 4, z: 1 };
    terrain.setGridFocus(cursor, null);
    terrain.setGridFocus(cursor, army);
    terrain.setGridFocus(cursor, null);
    terrain.setSurfacePresentation("ethereal");
    terrain.setGridFocus(cursor, null);
    terrain.setSurfacePresentation("world");
    terrain.setGridFocus(cursor, null);
    expect(rest.mock.calls).toEqual([[0], [1], [0]]);
    expect(focus.mock.calls).toEqual([
      [null, null],
      [cursor, army],
      [null, null],
      [cursor, null],
      [null, null],
    ]);
    terrain.dispose();
  });

  it("partitions signed coordinates relative to the visual origin with exact one-ring halos", () => {
    const requests = buildWorldmapTerrainPageRequests({
      cells: [worldCell(-1, 0, BiomeType.Grassland), worldCell(0, 0, BiomeType.Taiga), worldCell(1, 0, "Outline")],
      climate: NEUTRAL_BIOME_CLIMATE,
      mapCenter: 0,
      pageHeight: 2,
      pageOrigin: { col: -1, row: 0 },
      pageWidth: 2,
      subdivisions: 1,
    });

    expect(requests.map(({ pageKey }) => pageKey)).toEqual(["0,-1", "0,1"]);
    expect(requests[0].halo.map(({ col }) => col)).toEqual([1]);
    expect(requests[1].halo.map(({ col }) => col)).toEqual([0]);
    expect(requests[1].cells[0].biome).toBeNull();
    expect(requests[1].cells[0].previewBiome).toBeNull();
  });

  it("builds only camera pages while retaining neighbor cells for seamless edge samples", () => {
    const requests = buildWorldmapTerrainPageRequests({
      cells: [worldCell(0, 0, BiomeType.Grassland), worldCell(1, 0, BiomeType.Beach)],
      mapCenter: 0,
      pageHeight: 1,
      pageWidth: 1,
      pageOrigin: { col: 0, row: 0 },
      visiblePageKeys: ["0,0"],
    });
    expect(requests.map((request) => request.pageKey)).toEqual(["0,0"]);
    expect(requests[0].halo).toEqual([expect.objectContaining({ col: 1, row: 0, biome: BiomeType.Beach })]);
  });

  it("maps a complete four-by-four visual window to the same sixteen page keys", () => {
    const pageOrigin = { col: -12, row: -12 };
    const pageStarts = [-36, -12, 12, 36];
    const cells = pageStarts.flatMap((startRow) =>
      pageStarts.flatMap((startCol) =>
        Array.from({ length: 24 * 24 }, (_, index) =>
          worldCell(startCol + (index % 24), startRow + Math.floor(index / 24), BiomeType.Grassland),
        ),
      ),
    );
    const requests = buildWorldmapTerrainPageRequests({
      cells,
      mapCenter: 0,
      pageHeight: 24,
      pageOrigin,
      pageWidth: 24,
    });
    const visualPageKeys = pageStarts.flatMap((row) => pageStarts.map((col) => `${row},${col}`));

    expect(requests).toHaveLength(16);
    expect(new Set(requests.map(({ pageKey }) => pageKey))).toEqual(new Set(visualPageKeys));
  });

  it("propagates the explicit prop density into every prepared page", () => {
    const requests = buildWorldmapTerrainPageRequests({
      cells: [worldCell(0, 0, BiomeType.Grassland), worldCell(2, 0, BiomeType.Taiga)],
      mapCenter: 0,
      pageHeight: 1,
      pageOrigin: { col: 0, row: 0 },
      pageWidth: 1,
      propDensityMultiplier: 1.5,
    });

    expect(requests.map(({ propDensityMultiplier }) => propDensityMultiplier)).toEqual([1.5, 1.5]);
  });

  it("partitions a same-owner road across pages without changing its global segments", () => {
    const cells = Array.from({ length: 6 }, (_, col) => worldCell(col, 0, BiomeType.Grassland));
    const requests = buildWorldmapTerrainPageRequests({
      cells,
      mapCenter: 0,
      pageHeight: 1,
      pageOrigin: { col: 0, row: 0 },
      pageWidth: 3,
      roadAnchors: [
        { col: 0, owner: "1", row: 0, structureId: "west" },
        { col: 5, owner: "1", row: 0, structureId: "east" },
      ],
    });
    const segments = requests.flatMap(({ roadSegments }) => roadSegments);
    const segmentKeys = new Set(segments.map(({ start, end }) => `${start.join(",")}:${end.join(",")}`));

    expect(requests).toHaveLength(2);
    expect(requests.every(({ roadSegments }) => roadSegments.length > 0)).toBe(true);
    expect(segmentKeys).toHaveLength(5);
  });

  it("partitions authoritative structure level and category with the pages they influence", () => {
    const cells = Array.from({ length: 6 }, (_, col) => ({
      ...worldCell(col, 0, BiomeType.Grassland),
      occupied: col === 0 || col === 5,
    }));
    const requests = buildWorldmapTerrainPageRequests({
      cells,
      mapCenter: 0,
      pageHeight: 1,
      pageOrigin: { col: 0, row: 0 },
      pageWidth: 3,
      settlementAnchors: [
        { col: 0, level: 1, row: 0, structureId: "west", structureType: StructureType.Village },
        { col: 5, level: 4, row: 0, structureId: "east", structureType: StructureType.Realm },
      ],
    });

    expect(requests.map(({ settlementAnchors }) => settlementAnchors.map(({ structureId }) => structureId))).toEqual([
      ["west"],
      ["east"],
    ]);
  });

  it("reuses unchanged prepared pages and rebuilds only changed occupancy without a scheduler", async () => {
    stubPageWorker();
    const terrain = new WorldmapProceduralTerrain();
    const input = {
      cells: [worldCell(0, 0, BiomeType.Beach)],
      climate: NEUTRAL_BIOME_CLIMATE,
      mapCenter: 0,
      pageHeight: 2,
      pageOrigin: { col: 0, row: 0 },
      pageWidth: 2,
      subdivisions: 1,
    };

    await expect(terrain.presentAsync(input)).resolves.toMatchObject({
      builtPages: 1,
      commitMs: expect.any(Number),
      pages: 1,
      prepareMs: expect.any(Number),
      reusedPages: 0,
    });
    await expect(terrain.presentAsync(input)).resolves.toMatchObject({
      builtPages: 0,
      commitMs: expect.any(Number),
      prepareMs: 0,
      reusedPages: 1,
    });
    await expect(
      terrain.presentAsync({ ...input, cells: [{ ...input.cells[0], occupied: true }] }),
    ).resolves.toMatchObject({ builtPages: 1, reusedPages: 0 });
    expect(terrain.getPresentedCellCount()).toBe(1);
    const metrics = terrain.getPresentMetrics();
    // 4 + 3 + 4: each coherent changed page is one task; the reused page schedules none.
    expect(metrics.presentTasks).toBe(11);
    expect(metrics.presentTaskMaxMs).toBeGreaterThanOrEqual(
      Math.max(metrics.presentPageTaskMaxMs, metrics.presentRequestsMaxMs),
    );
    terrain.dispose();
  });

  it("commits an authoritative composite as one coherent page group", async () => {
    stubPageWorker();
    const scheduler = createRecordingScheduler();
    const terrain = new WorldmapProceduralTerrain();

    await expect(terrain.presentAsync(twoPageInput(), scheduler)).resolves.toMatchObject({
      builtPages: 2,
      pages: 2,
      reusedPages: 0,
    });

    expect(scheduler.lanes).toEqual(new Set(["critical"]));
    expect(scheduler.owners).toEqual([
      "terrain:present:partition",
      "terrain:present:roads",
      "terrain:present:request",
      "terrain:present:request",
      "terrain:present:page",
    ]);
    terrain.dispose();
  });

  it("counts an unexplored page as presented terrain, since fog is what an unexplored region shows", async () => {
    stubPageWorker();
    const terrain = new WorldmapProceduralTerrain();
    await terrain.presentAsync({
      cells: [worldCell(0, 0, "Outline"), worldCell(1, 0, "Outline")],
      climate: NEUTRAL_BIOME_CLIMATE,
      mapCenter: 0,
      pageHeight: 2,
      pageOrigin: { col: 0, row: 0 },
      pageWidth: 2,
      subdivisions: 1,
    });

    expect(terrain.getPresentedCellCount()).toBe(2);
    terrain.clear();
    expect(terrain.getPresentedCellCount()).toBe(0);
  });

  it("shows the first page with its fog before a slow second page is ready", async () => {
    const input = distantPagesInput();
    const requests = buildWorldmapTerrainPageRequests(input);
    let resolveSecond!: (page: PreparedTerrainPage) => void;
    const pendingSecond = new Promise<PreparedTerrainPage>((resolve) => {
      resolveSecond = resolve;
    });
    vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation((request) =>
      request.pageKey === requests[1].pageKey ? pendingSecond : Promise.resolve(prepareTerrainPage(request)),
    );
    const fog = vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const terrain = new WorldmapProceduralTerrain();
    const presentation = terrain.presentAsync(input);
    await vi.waitFor(() => expect(terrain.getPresentedPageKeys()).toEqual([requests[0].pageKey]));
    expect(terrain.getPresentedCellCount()).toBe(1);
    expect(fog).toHaveBeenCalledWith([expect.objectContaining({ request: requests[0] })]);
    resolveSecond(prepareTerrainPage(requests[1]));
    await expect(presentation).resolves.toMatchObject({ pages: 2 });
    expect(terrain.getPresentedPageKeys()).toEqual(requests.map((request) => request.pageKey));
    terrain.dispose();
  });

  it("prepares only the next page while the current page waits for its fog commit", async () => {
    const input = distantPagesInput();
    input.cells.push(worldCell(20, 0, BiomeType.Taiga));
    const requests = buildWorldmapTerrainPageRequests(input);
    const prepare = vi
      .spyOn(ProceduralTerrain.prototype, "preparePageAsync")
      .mockImplementation(async (request) => prepareTerrainPage(request));
    let releaseFog!: () => void;
    const fogReady = new Promise<null>((resolve) => {
      releaseFog = () => resolve(null);
    });
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockReturnValueOnce(fogReady).mockResolvedValue(null);
    const terrain = new WorldmapProceduralTerrain();
    const presentation = terrain.presentAsync(input);
    await vi.waitFor(() =>
      expect(prepare.mock.calls.map(([request]) => request.pageKey)).toEqual(
        requests.slice(0, 2).map((r) => r.pageKey),
      ),
    );
    expect(terrain.getPresentedPageKeys()).toEqual([]);
    releaseFog();
    await expect(presentation).resolves.toMatchObject({ pages: 3 });
    terrain.dispose();
  });

  it("draws a page whose build throws as plain ground, and says so loudly", async () => {
    const input = distantPagesInput();
    const requests = buildWorldmapTerrainPageRequests(input);
    const reported = vi.spyOn(console, "error").mockImplementation(() => {});
    const built: Array<{ pageKey: string; plain: boolean }> = [];
    vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation(async (request) => {
      built.push({ pageKey: request.pageKey, plain: request.plain === true });
      if (request.pageKey === requests[1].pageKey && !request.plain) throw new Error("Page preparation failed");
      return prepareTerrainPage(request);
    });
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const terrain = new WorldmapProceduralTerrain();
    await expect(terrain.presentAsync(input)).resolves.toMatchObject({ pages: 2 });
    // Both pages are on screen: the one that threw was built again as its ground alone.
    expect(terrain.getPresentedPageKeys().toSorted()).toEqual(requests.map(({ pageKey }) => pageKey).toSorted());
    expect(built.filter(({ plain }) => plain)).toEqual([{ pageKey: requests[1].pageKey, plain: true }]);
    expect(String(reported.mock.calls[0][0])).toContain(requests[1].pageKey);
    terrain.dispose();
  });

  it("propagates the failure when even the page's plain ground cannot be built", async () => {
    const input = distantPagesInput();
    const requests = buildWorldmapTerrainPageRequests(input);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation(async (request) => {
      if (request.pageKey === requests[1].pageKey) throw new Error("Page preparation failed");
      return prepareTerrainPage(request);
    });
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const terrain = new WorldmapProceduralTerrain();
    await expect(terrain.presentAsync(input)).rejects.toThrow("Page preparation failed");
    expect(terrain.getPresentedPageKeys()).toEqual([requests[0].pageKey]);
    terrain.dispose();
  });

  it("commits the ground alone when a commit refuses the pages' props", async () => {
    const reported = vi.spyOn(console, "error").mockImplementation(() => {});
    stubPageWorker();
    const commit = vi.spyOn(ProceduralTerrain.prototype, "commitPages").mockImplementationOnce(() => {
      throw new Error("Terrain prop pool pine holds 16 pages and has no slot left for page 0:0");
    });
    const terrain = new WorldmapProceduralTerrain();
    await expect(terrain.presentAsync(singlePageInput(0))).resolves.toMatchObject({ pages: 1 });
    expect(commit).toHaveBeenCalledTimes(2);
    const [committed] = commit.mock.calls[1][0];
    expect(committed.propInstances).toEqual([]);
    expect(terrain.getPresentedPageKeys()).toEqual([committed.request.pageKey]);
    expect(String(reported.mock.calls[0][0])).toContain(committed.request.pageKey);
    terrain.dispose();
  });

  it("stops queuing pages when a presentation is superseded during its fog commit", async () => {
    const input = distantPagesInput();
    input.cells.push(worldCell(20, 0, BiomeType.Taiga));
    const prepare = vi
      .spyOn(ProceduralTerrain.prototype, "preparePageAsync")
      .mockImplementation(async (request) => prepareTerrainPage(request));
    let releaseFog!: () => void;
    const fogReady = new Promise<null>((resolve) => {
      releaseFog = () => resolve(null);
    });
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockReturnValueOnce(fogReady).mockResolvedValue(null);
    const terrain = new WorldmapProceduralTerrain();
    const superseded = terrain.presentAsync(input);
    await vi.waitFor(() => expect(prepare).toHaveBeenCalledTimes(2));
    await expect(terrain.presentAsync({ ...input, cells: [input.cells[0]] })).resolves.toMatchObject({ pages: 1 });
    releaseFog();
    await expect(superseded).resolves.toBeNull();
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(terrain.getPresentedPageKeys()).toEqual([buildWorldmapTerrainPageRequests(input)[0].pageKey]);
    terrain.dispose();
  });

  it("releases camera readiness while an optional margin page is still preparing", async () => {
    const input = distantPagesInput();
    const requests = buildWorldmapTerrainPageRequests(input);
    let resolveMargin!: (page: PreparedTerrainPage) => void;
    const margin = new Promise<PreparedTerrainPage>((resolve) => {
      resolveMargin = resolve;
    });
    vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation((request) =>
      request.pageKey === requests[1].pageKey ? margin : Promise.resolve(prepareTerrainPage(request)),
    );
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const ready = vi.fn();
    const terrain = new WorldmapProceduralTerrain();
    const presentation = terrain.presentAsync({
      ...input,
      criticalPageKeys: [requests[0].pageKey],
      onCriticalPagesReady: ready,
    });
    await vi.waitFor(() => expect(terrain.getPresentedPageKeys()).toEqual([requests[0].pageKey]));
    expect(ready).toHaveBeenCalledTimes(1);
    resolveMargin(prepareTerrainPage(requests[1]));
    await presentation;
    expect(ready).toHaveBeenCalledTimes(1);
    terrain.dispose();
  });

  it("retains pages still in view while preparing newly exposed terrain", async () => {
    stubPageWorker();
    const terrain = new WorldmapProceduralTerrain();
    await terrain.presentAsync(distantPagesInput());
    let resolveNew!: (page: PreparedTerrainPage) => void;
    const pendingNew = new Promise<PreparedTerrainPage>((resolve) => {
      resolveNew = resolve;
    });
    const input = {
      ...distantPagesInput(),
      cells: [worldCell(10, 0, BiomeType.Beach), worldCell(20, 0, BiomeType.Taiga)],
    };
    const request = buildWorldmapTerrainPageRequests(input)[1];
    vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockReturnValue(pendingNew);
    const presentation = terrain.presentAsync(input);
    await vi.waitFor(() => expect(terrain.getPresentedPageKeys()).toContain("0,10"));
    resolveNew(prepareTerrainPage(request));
    await presentation;
    expect(terrain.getPresentedPageKeys()).toEqual(["0,10", "0,20"]);
    terrain.dispose();
  });

  it("schedules no page task for a page already presented with the same fingerprint", async () => {
    stubPageWorker();
    const scheduler = createRecordingScheduler();
    const terrain = new WorldmapProceduralTerrain();
    const input = distantPagesInput();
    await terrain.presentAsync(input, scheduler);

    scheduler.owners.length = 0;
    await expect(terrain.presentAsync(input, scheduler)).resolves.toMatchObject({ builtPages: 0, reusedPages: 2 });
    expect(scheduler.owners.filter(isPageStep)).toHaveLength(0);

    scheduler.owners.length = 0;
    const changed = { ...input, cells: [input.cells[0], { ...input.cells[1], occupied: true }] };
    await expect(terrain.presentAsync(changed, scheduler)).resolves.toMatchObject({ builtPages: 1, reusedPages: 1 });
    expect(scheduler.owners.filter(isPageStep)).toHaveLength(1);
    terrain.dispose();
  });

  it("stops scheduling and resolves null when a newer presentation supersedes it mid-pipeline", async () => {
    const input = singlePageInput(0);
    const request = buildWorldmapTerrainPageRequests(input)[0];
    let resolvePage: (page: PreparedTerrainPage) => void = () => undefined;
    const pendingPage = new Promise<PreparedTerrainPage>((resolve) => {
      resolvePage = resolve;
    });
    const preparePageAsync = vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockReturnValue(pendingPage);
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const scheduler = createRecordingScheduler();
    const terrain = new WorldmapProceduralTerrain();

    const superseded = terrain.presentAsync(input, scheduler);
    await vi.waitFor(() =>
      expect(scheduler.owners).toEqual([
        "terrain:present:partition",
        "terrain:present:roads",
        "terrain:present:request",
      ]),
    );
    scheduler.owners.length = 0;

    const latest = terrain.presentAsync(input, scheduler);
    expect(preparePageAsync).toHaveBeenCalledTimes(1);
    resolvePage(prepareTerrainPage(request));

    await expect(superseded).resolves.toBeNull();
    await expect(latest).resolves.toMatchObject({ builtPages: 0, preparedCachePages: 1, reusedPages: 1 });
    expect(scheduler.owners).toEqual([
      "terrain:present:partition",
      "terrain:present:roads",
      "terrain:present:request",
      "terrain:present:page",
    ]);
    terrain.dispose();
  });

  it("does not queue remaining worker pages after a presentation is superseded", async () => {
    const input = distantPagesInput();
    const firstRequest = buildWorldmapTerrainPageRequests(input)[0];
    let resolveFirstPage: (page: PreparedTerrainPage) => void = () => undefined;
    const firstPage = new Promise<PreparedTerrainPage>((resolve) => {
      resolveFirstPage = resolve;
    });
    const preparePageAsync = vi
      .spyOn(ProceduralTerrain.prototype, "preparePageAsync")
      .mockImplementation((request) =>
        request.pageKey === firstRequest.pageKey ? firstPage : Promise.resolve(prepareTerrainPage(request)),
      );
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const terrain = new WorldmapProceduralTerrain();

    const superseded = terrain.presentAsync(input);
    await vi.waitFor(() => expect(preparePageAsync).toHaveBeenCalledOnce());
    const latest = terrain.presentAsync({ ...singlePageInput(0), cells: [input.cells[0]] });
    resolveFirstPage(prepareTerrainPage(firstRequest));

    await expect(superseded).resolves.toBeNull();
    await expect(latest).resolves.toMatchObject({ builtPages: 0, reusedPages: 1 });
    expect(preparePageAsync.mock.calls.map(([request]) => request.pageKey)).toEqual([firstRequest.pageKey]);
    terrain.dispose();
  });

  it("rebuilds the pages whose halo or settlement influence changed", async () => {
    stubPageWorker();
    const terrain = new WorldmapProceduralTerrain();
    const input = twoPageInput();
    await terrain.presentAsync(input);

    const neighbourChanged = { ...input, cells: [worldCell(1, 0, BiomeType.Taiga), input.cells[1]] };
    await expect(terrain.presentAsync(neighbourChanged)).resolves.toMatchObject({ builtPages: 2, reusedPages: 0 });

    const anchor = { col: 2, level: 1, row: 0, structureId: "east", structureType: StructureType.Realm };
    await expect(terrain.presentAsync({ ...neighbourChanged, settlementAnchors: [anchor] })).resolves.toMatchObject({
      builtPages: 2,
      reusedPages: 0,
    });
    await expect(
      terrain.presentAsync({ ...neighbourChanged, settlementAnchors: [{ ...anchor, level: 3 }] }),
    ).resolves.toMatchObject({ builtPages: 2, reusedPages: 0 });
    terrain.dispose();
  });

  it("keeps one prepared version per page: a changed page replaces its older version in the cache", async () => {
    stubPageWorker();
    const terrain = new WorldmapProceduralTerrain();
    const input = {
      cells: [worldCell(0, 0, BiomeType.Beach)],
      climate: NEUTRAL_BIOME_CLIMATE,
      mapCenter: 0,
      pageHeight: 2,
      pageOrigin: { col: 0, row: 0 },
      pageWidth: 2,
      subdivisions: 1,
    };
    const occupied = { ...input, cells: [{ ...input.cells[0], occupied: true }] };

    await expect(terrain.presentAsync(input)).resolves.toMatchObject({ builtPages: 1, preparedCachePages: 1 });
    // The page changes over a session (a reveal, a neighbour): each change replaces the cached version.
    for (let change = 0; change < 5; change += 1) {
      await expect(terrain.presentAsync(change % 2 ? input : occupied)).resolves.toMatchObject({
        builtPages: 1,
        preparedCachePages: 1,
        reusedPages: 0,
      });
    }
    // The latest version is still a cache hit.
    await expect(terrain.presentAsync(occupied)).resolves.toMatchObject({ builtPages: 0, reusedPages: 1 });
    terrain.dispose();
  });

  it("reuses a prepared page after more than one intervening camera window", async () => {
    stubPageWorker();
    const terrain = new WorldmapProceduralTerrain();

    await expect(terrain.presentAsync(singlePageInput(0))).resolves.toMatchObject({ preparedCachePages: 1 });
    await expect(terrain.presentAsync(singlePageInput(10))).resolves.toMatchObject({ preparedCachePages: 2 });
    await expect(terrain.presentAsync(singlePageInput(20))).resolves.toMatchObject({ preparedCachePages: 3 });
    await expect(terrain.presentAsync(singlePageInput(0))).resolves.toMatchObject({
      builtPages: 0,
      preparedCachePages: 3,
      reusedPages: 1,
    });
    terrain.dispose();
  });

  it("bounds the prepared-page LRU while retaining recently visited pages", async () => {
    stubCachePageSizes(2 * 1024 * 1024 - 4096);
    const terrain = new WorldmapProceduralTerrain();

    for (let page = 0; page < 65; page += 1) {
      await terrain.presentAsync(singlePageInput(page * 2));
    }

    await expect(terrain.presentAsync(singlePageInput(128))).resolves.toMatchObject({
      builtPages: 0,
      preparedCachePages: 64,
      reusedPages: 1,
    });
    await expect(terrain.presentAsync(singlePageInput(0))).resolves.toMatchObject({
      builtPages: 1,
      preparedCachePages: 64,
      reusedPages: 0,
    });
    terrain.dispose();
  });

  it("builds the newly focused page before the rest of the visible window", async () => {
    const preparedPageKeys: string[] = [];
    vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation((request) => {
      preparedPageKeys.push(request.pageKey);
      return Promise.resolve(prepareTerrainPage(request));
    });
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const terrain = new WorldmapProceduralTerrain();

    await terrain.presentAsync({ ...distantPagesInput(), priorityPageKeys: ["0,10", "0,0", "0,10"] });

    expect(preparedPageKeys).toEqual(["0,10", "0,0"]);
    terrain.dispose();
  });

  it("commits a complete page before a matching presentation supersedes its queued work", async () => {
    vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation((request) =>
      Promise.resolve(prepareTerrainPage(request)),
    );
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const scheduler = createControlledScheduler();
    const terrain = new WorldmapProceduralTerrain();
    const input = singlePageInput(0);

    const first = terrain.presentAsync(input, scheduler);
    await scheduler.runUntil("terrain:present:page");

    expect(terrain.getShroudStats().instances).toBe(1);

    const second = terrain.presentAsync(input, scheduler);
    await scheduler.runUntilSettled(Promise.allSettled([first, second]));

    await expect(first).resolves.toBeNull();
    await expect(second).resolves.toMatchObject({ pages: 1, reusedPages: 1 });
    expect(terrain.getShroudStats().instances).toBe(1);
    terrain.dispose();
  });

  it("presents a ready focus page while an unrelated cold page is still preparing", async () => {
    let resolveCold: (page: PreparedTerrainPage) => void = () => undefined;
    let coldRequest: Parameters<typeof prepareTerrainPage>[0] | undefined;
    const coldPage = new Promise<PreparedTerrainPage>((resolve) => {
      resolveCold = resolve;
    });
    vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation((request) => {
      if (request.pageKey === "0,10") {
        coldRequest = request;
        return coldPage;
      }
      return Promise.resolve(prepareTerrainPage(request));
    });
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const terrain = new WorldmapProceduralTerrain();

    const presentation = terrain.presentAsync({
      ...distantPagesInput(),
      commitMode: "ambient",
      priorityPageKeys: ["0,0"],
    });
    await vi.waitFor(() => expect(terrain.getPresentedCellCount()).toBe(1));

    const focus = terrainHexToWorld(0, 0);
    expect(coldRequest).toBeDefined();
    expect(terrain.sampleSurface(focus.x, focus.z).biome).toBe(BiomeType.Grassland);
    expect(terrain.getPresentedCellCount()).toBe(1);

    resolveCold(prepareTerrainPage(coldRequest!));
    await expect(presentation).resolves.toMatchObject({ pages: 2 });
    terrain.dispose();
  });

  it("finishes each ambient page's fog before requesting the next page from the shared worker", async () => {
    const workerOrder: string[] = [];
    vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation((request) => {
      workerOrder.push(`page:${request.pageKey}`);
      return Promise.resolve(prepareTerrainPage(request));
    });
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockImplementation(async (pages) => {
      workerOrder.push(`fog:${pages.map(({ request }) => request.pageKey).join("+")}`);
      return null;
    });
    const terrain = new WorldmapProceduralTerrain();
    await terrain.presentAsync({ ...distantPagesInput(), commitMode: "ambient", priorityPageKeys: ["0,0"] });

    expect(workerOrder).toEqual(["page:0,0", "fog:0,0", "page:0,10", "fog:0,0+0,10"]);
    terrain.dispose();
  });

  it("settles a fully stalled superseded request without starting further worker work", async () => {
    const never = new Promise<PreparedTerrainPage>(() => undefined);
    const preparePage = vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation((request) => {
      if (request.pageKey === "0,0") return never;
      return Promise.resolve(prepareTerrainPage(request));
    });
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const terrain = new WorldmapProceduralTerrain();
    const superseded = terrain.presentAsync({
      ...distantPagesInput(),
      cells: [...distantPagesInput().cells, worldCell(20, 0, BiomeType.Taiga)],
      commitMode: "ambient",
    });
    await vi.waitFor(() => expect(preparePage.mock.calls.map(([request]) => request.pageKey)).toEqual(["0,0"]));

    const latest = terrain.presentAsync(singlePageInput(30));

    await expect(superseded).resolves.toBeNull();
    await expect(latest).resolves.toMatchObject({ pages: 1 });
    expect(preparePage.mock.calls.map(([request]) => request.pageKey)).toEqual(["0,0", "0,30"]);
    terrain.dispose();
  });

  it("settles stalled callers when cleared or disposed", async () => {
    for (const stop of ["clear", "dispose"] as const) {
      vi.restoreAllMocks();
      const prepare = vi
        .spyOn(ProceduralTerrain.prototype, "preparePageAsync")
        .mockReturnValue(new Promise<PreparedTerrainPage>(() => undefined));
      const terrain = new WorldmapProceduralTerrain();
      const presentation = terrain.presentAsync(singlePageInput(0));
      await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());

      terrain[stop]();

      await expect(presentation).resolves.toBeNull();
      expect(terrain.getPresentationCoverage().pages).toEqual([]);
      if (stop === "clear") terrain.dispose();
    }
  });

  it("propagates a worker that fails the page and its plain ground, and allows the same target to retry", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const preparePage = vi
      .spyOn(ProceduralTerrain.prototype, "preparePageAsync")
      .mockRejectedValueOnce(new Error("injected worker failure"))
      .mockRejectedValueOnce(new Error("injected worker failure"))
      .mockImplementation((request) => Promise.resolve(prepareTerrainPage(request)));
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const terrain = new WorldmapProceduralTerrain();

    await expect(terrain.presentAsync(singlePageInput(0))).rejects.toThrow("injected worker failure");
    await expect(terrain.presentAsync(singlePageInput(0))).resolves.toMatchObject({ builtPages: 1, pages: 1 });
    expect(preparePage).toHaveBeenCalledTimes(3);
    terrain.dispose();
  });

  it("commits every page affected by one authoritative boundary change in one task", async () => {
    stubPageWorker();
    const scheduler = createRecordingScheduler();
    const commitPages = vi.spyOn(ProceduralTerrain.prototype, "commitPages");
    const terrain = new WorldmapProceduralTerrain();
    const input = twoPageInput();
    await terrain.presentAsync(input, scheduler);
    scheduler.owners.length = 0;

    const changed = { ...input, cells: [worldCell(1, 0, BiomeType.Taiga), input.cells[1]] };
    await terrain.presentAsync(changed, scheduler);

    expect(scheduler.owners.filter(isPageStep)).toEqual(["terrain:present:page"]);
    expect(commitPages.mock.lastCall?.[0].map(({ request }) => request.pageKey)).toEqual(["0,0", "0,2"]);
    const west = terrainHexToWorld(1, 0);
    const east = terrainHexToWorld(2, 0);
    expect(terrain.sampleSurface(west.x, west.z).biome).toBe(BiomeType.Taiga);
    expect(terrain.sampleSurface(east.x, east.z).biome).toBe(BiomeType.Beach);
    terrain.dispose();
  });

  it("reports requested, source-ready, complete-page, and converged-window milestones", async () => {
    stubPageWorker();
    const terrain = new WorldmapProceduralTerrain();
    const events: TerrainPresentationEvent[] = [];

    const presentation = terrain.presentAsync(singlePageInput(0), undefined, (event) => events.push(event));
    expect(events).toEqual([expect.objectContaining({ kind: "requested", revision: 1 })]);
    await presentation;

    expect(events.map(({ kind }) => kind)).toEqual(["requested", "source_ready", "page_complete", "window_complete"]);
    const sourceReady = events.find((event) => event.kind === "source_ready");
    const pageComplete = events.find((event) => event.kind === "page_complete");
    expect(sourceReady).toMatchObject({ requestedPages: [{ fingerprint: null, pageKey: "0,0" }] });
    expect(pageComplete).toMatchObject({
      completedPageKeys: ["0,0"],
      coverage: { fog: true, geometry: true, props: "stored" },
      pageKey: "0,0",
      requiredPageKeys: ["0,0"],
      work: { source: "built" },
    });
    if (pageComplete?.kind === "page_complete") {
      expect(pageComplete.fingerprint.length).toBeLessThan(100);
      expect(Number.isFinite(pageComplete.completedAtMs)).toBe(true);
      expect(Number.isFinite(pageComplete.sourceReadyAtMs)).toBe(true);
    }
    expect(terrain.getPresentationCoverage()).toMatchObject({
      pages: [{ coverage: { props: "stored" }, pageKey: "0,0" }],
      revision: 1,
    });
    terrain.dispose();
  });

  it("keeps a missing worker duration missing in page, window, and public diagnostics", async () => {
    vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation(async (request) => {
      const page = prepareTerrainPage(request);
      return { ...page, diagnostics: { ...page.diagnostics, prepareMs: Number.NaN } };
    });
    vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
    const terrain = new WorldmapProceduralTerrain();
    const events: TerrainPresentationEvent[] = [];

    const diagnostics = await terrain.presentAsync(singlePageInput(0), undefined, (event) => events.push(event));

    expect(diagnostics?.prepareMs).toBe(Number.NaN);
    expect(events.find((event) => event.kind === "page_complete")).toMatchObject({
      work: { workerBuildMs: null },
    });
    expect(events.find((event) => event.kind === "window_complete")).toMatchObject({
      work: { workerBuildMs: null },
    });
    terrain.dispose();
  });

  it("reports known no-op work as zero in a mixed cached and built atomic window", async () => {
    stubPageWorker();
    const terrain = new WorldmapProceduralTerrain();
    const input = distantPagesInput();
    await terrain.presentAsync(input);
    const events: TerrainPresentationEvent[] = [];
    const changed = { ...input, cells: [input.cells[0], { ...input.cells[1], occupied: true }] };

    await terrain.presentAsync(changed, undefined, (event) => events.push(event));

    const pageEvents = events.filter((event) => event.kind === "page_complete");
    expect(pageEvents).toHaveLength(2);
    expect(pageEvents.find((event) => event.pageKey === "0,0")).toMatchObject({
      commitCpuMs: 0,
      work: { queueWaitMs: 0, source: "cache", workerBuildMs: 0 },
    });
    const built = pageEvents.find((event) => event.pageKey === "0,10");
    expect(built).toMatchObject({ work: { source: "built" } });
    if (built?.kind === "page_complete") {
      expect(Number.isFinite(built.commitCpuMs)).toBe(true);
      expect(Number.isFinite(built.work.queueWaitMs)).toBe(true);
    }
    expect(events.find((event) => event.kind === "window_complete")).toMatchObject({
      work: {
        builtPages: 1,
        queueWaitMs: expect.any(Number),
        reusedPages: 1,
        workerBuildMs: expect.any(Number),
      },
    });
    terrain.dispose();
  });

  it("keeps a full ambient window bounded while replacing all sixteen pages", async () => {
    stubPageWorker();
    const terrain = new WorldmapProceduralTerrain();
    await terrain.loadProps();
    const inputForColumns = (startCol: number) => ({
      cells: Array.from({ length: 16 }, (_, offset) => worldCell(startCol + offset, 0, BiomeType.Grassland)),
      climate: NEUTRAL_BIOME_CLIMATE,
      commitMode: "ambient" as const,
      mapCenter: 0,
      pageHeight: 1,
      pageOrigin: { col: 0, row: 0 },
      pageWidth: 1,
      subdivisions: 1,
    });
    await terrain.presentAsync(inputForColumns(0));
    await terrain.presentAsync(inputForColumns(16));

    const coverage = terrain.getPresentationCoverage();
    expect(coverage.pages).toHaveLength(16);
    expect(new Set(coverage.pages.map(({ pageKey }) => pageKey))).toEqual(
      new Set(Array.from({ length: 16 }, (_, offset) => `0,${16 + offset}`)),
    );
    expect(coverage.pages.every(({ coverage: page }) => page.props === "uploaded")).toBe(true);
    terrain.dispose();
  });

  it("charges the signature in addition to geometry when two pages alone fill the budget", async () => {
    stubCachePageSizes(64 * 1024 * 1024);
    const terrain = new WorldmapProceduralTerrain();
    await terrain.presentAsync(singlePageInput(0));
    terrain.clear();
    await expect(terrain.presentAsync(singlePageInput(2))).resolves.toMatchObject({ preparedCachePages: 1 });
    await expect(terrain.presentAsync(singlePageInput(0))).resolves.toMatchObject({ builtPages: 1 });
    terrain.dispose();
  });

  it("evicts by retained geometry bytes in LRU order without charging repeated cache hits again", async () => {
    stubCachePageSizes(60 * 1024 * 1024);
    const terrain = new WorldmapProceduralTerrain();
    await terrain.presentAsync(singlePageInput(0));
    await expect(terrain.presentAsync(singlePageInput(2))).resolves.toMatchObject({ preparedCachePages: 2 });
    for (let hit = 0; hit < 3; hit++) {
      await expect(terrain.presentAsync(singlePageInput(0))).resolves.toMatchObject({
        builtPages: 0,
        preparedCachePages: 2,
      });
    }
    await expect(terrain.presentAsync(singlePageInput(4))).resolves.toMatchObject({
      builtPages: 1,
      preparedCachePages: 2,
    });
    await expect(terrain.presentAsync(singlePageInput(0))).resolves.toMatchObject({ builtPages: 0 });
    await expect(terrain.presentAsync(singlePageInput(2))).resolves.toMatchObject({ builtPages: 1 });
    terrain.dispose();
  });

  it("retains only the last matching page across crossings and rebuilds changed ground", async () => {
    stubCachePageSizes(60 * 1024 * 1024);
    const terrain = new WorldmapProceduralTerrain();
    const first = singlePageInput(0);
    const replacement = { ...first, cells: [{ ...first.cells[0], occupied: true }] };
    await terrain.presentAsync(first);
    await terrain.presentAsync(singlePageInput(2));
    await expect(terrain.presentAsync(replacement)).resolves.toMatchObject({ builtPages: 1, preparedCachePages: 2 });
    await expect(terrain.presentAsync(singlePageInput(2))).resolves.toMatchObject({ builtPages: 0 });
    await expect(terrain.presentAsync(first)).resolves.toMatchObject({ builtPages: 1 });

    terrain.clear();
    expect(terrain.getPresentedCellCount()).toBe(0);
    await expect(terrain.presentAsync(singlePageInput(2))).resolves.toMatchObject({
      builtPages: 0,
      preparedCachePages: 2,
    });
    terrain.clear();
    await expect(terrain.presentAsync(first)).resolves.toMatchObject({ builtPages: 0, preparedCachePages: 2 });
    expect(terrain.getPresentedCellCount()).toBe(1);
    terrain.clear();
    await expect(terrain.presentAsync(replacement)).resolves.toMatchObject({ builtPages: 1, preparedCachePages: 2 });
    terrain.dispose();
  });
});

/** Exercise the cache byte budget with real small pages, without allocating hundreds of megabytes in tests. */
function stubCachePageSizes(bytes: number): void {
  vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation(async (request) => {
    const page = prepareTerrainPage(request);
    return {
      ...page,
      diagnostics: {
        ...page.diagnostics,
        geometryBytes: bytes,
      },
    };
  });
  vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
}

/** Builds pages on the calling thread: jsdom has no Worker, and the fog mask never needs one for these windows. */
function stubPageWorker(): void {
  vi.spyOn(ProceduralTerrain.prototype, "preparePageAsync").mockImplementation((request) =>
    Promise.resolve(prepareTerrainPage(request)),
  );
  vi.spyOn(ProceduralTerrain.prototype, "prepareFogMaskAsync").mockResolvedValue(null);
}

function createRecordingScheduler(): FrameBudgetWorkScheduler & { lanes: Set<FrameBudgetWorkLane>; owners: string[] } {
  const lanes = new Set<FrameBudgetWorkLane>();
  const owners: string[] = [];
  return {
    lanes,
    owners,
    schedule(lane, work, owner) {
      lanes.add(lane);
      owners.push(owner ?? "");
      try {
        return Promise.resolve(work());
      } catch (error) {
        return Promise.reject(error);
      }
    },
  };
}

function createControlledScheduler(): FrameBudgetWorkScheduler & {
  runUntilSettled(presentations: Promise<unknown>): Promise<void>;
  runUntil(owner: string): Promise<void>;
} {
  const tasks: Array<{ owner: string; run(): Promise<void> }> = [];
  let taskArrived: () => void = () => undefined;
  const nextTask = () =>
    tasks.length > 0 ? Promise.resolve() : new Promise<void>((arrived) => (taskArrived = arrived));
  const runNext = async () => {
    const task = tasks.shift()!;
    await task.run();
    return task.owner;
  };
  return {
    schedule(_lane, work, owner) {
      return new Promise((resolve, reject) => {
        tasks.push({
          owner: owner ?? "",
          async run() {
            try {
              resolve(await work());
            } catch (error) {
              reject(error);
            }
          },
        });
        taskArrived();
      });
    },
    async runUntilSettled(presentations) {
      await Promise.race([nextTask(), presentations]);
      while (tasks.length > 0) {
        await runNext();
        await Promise.race([nextTask(), presentations]);
      }
    },
    async runUntil(owner) {
      for (let attempts = 0; attempts < 50; attempts += 1) {
        await nextTask();
        if ((await runNext()) === owner) return;
      }
      throw new Error(`Scheduled terrain task did not run: ${owner}`);
    },
  };
}

function isPageStep(owner: string): boolean {
  return owner === "terrain:present:page";
}

/** Two pages whose cells neighbour each other, so each page's halo holds the other's cell. */
function twoPageInput() {
  return {
    cells: [worldCell(1, 0, BiomeType.Grassland), worldCell(2, 0, BiomeType.Beach)],
    climate: NEUTRAL_BIOME_CLIMATE,
    mapCenter: 0,
    pageHeight: 2,
    pageOrigin: { col: 0, row: 0 },
    pageWidth: 2,
    subdivisions: 1,
  };
}

/** Two pages too far apart to share a halo, so a change in one leaves the other's request identical. */
function distantPagesInput() {
  return {
    commitMode: "ambient" as const,
    ...twoPageInput(),
    cells: [worldCell(0, 0, BiomeType.Grassland), worldCell(10, 0, BiomeType.Beach)],
  };
}

function singlePageInput(col: number) {
  return {
    cells: [worldCell(col, 0, "Outline")],
    climate: NEUTRAL_BIOME_CLIMATE,
    mapCenter: 0,
    pageHeight: 2,
    pageOrigin: { col: 0, row: 0 },
    pageWidth: 2,
    subdivisions: 1,
  };
}

function worldCell(col: number, row: number, biomeKey: string) {
  return { biomeKey, col, occupied: false, row };
}

import { afterEach, expect, it, vi } from "vitest";
import type { GraphicsDevice } from "@/three/graphics-preferences";

const preparation = vi.hoisted(() => ({ settle: vi.fn() }));
vi.mock("@/three/model-preparation", async (original) => ({
  ...(await original<typeof import("@/three/model-preparation")>()),
  whenModelPreparationSettles: preparation.settle,
}));

const { whenModelPreparationSettles } =
  await vi.importActual<typeof import("@/three/model-preparation")>("@/three/model-preparation");
const { configManager } = await import("@bibliothecadao/eternum");
const { settleGraphics } = await import("@/three/render-profile");
const { default: WorldmapScene } = await import("./worldmap");

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const NEVER_ENDS = () => new Promise<void>(() => {});

const DESKTOP_ON_WEBGL = { drawsWithWebGpu: false, compilesShadersSynchronously: true, isPhone: false };
const PHONE_ON_WEBGL = { drawsWithWebGpu: false, compilesShadersSynchronously: true, isPhone: true };
const PHONE_ON_WEBGPU = { drawsWithWebGpu: true, compilesShadersSynchronously: false, isPhone: true };

const enteringTheMap = (device: GraphicsDevice, exploreSites?: () => Promise<void>) => {
  const order: string[] = [];
  const compilesBlockFrames = device.compilesShadersSynchronously;
  settleGraphics(device);
  const step = (name: string) => async () => void order.push(name);
  vi.spyOn(configManager, "isFrontier").mockReturnValue(true);
  preparation.settle.mockImplementation(async (atMostMs: number, afterWork: Promise<unknown>) => {
    const outcome = await whenModelPreparationSettles(atMostMs, afterWork);
    order.push(`models ${outcome}`);
    return outcome;
  });
  const scene = Object.assign(Object.create(WorldmapScene.prototype), {
    armyManager: { prepareCharacterRuntime: () => order.push("troops"), prewarmExploreModels: step("explore armies") },
    mapSiteManager: { prewarmExploreSites: exploreSites ?? step("explore sites") },
    structureManager: { prewarmExploreModels: step("explore structures") },
    spireManager: { prewarmExploreModel: step("explore spire") },
    sceneManager: { getSceneByName: () => ({ prepareAhead: () => order.push("realm") }) },
    compilePipelines: Object.assign(async () => void order.push("compile the view"), {
      blocksFrames: () => compilesBlockFrames,
    }),
    explorePrewarmCancelled: false,
    scene: {},
  }) as { waitForEntryModels(): Promise<void> };
  return { order, entered: scene.waitForEntryModels() };
};

it("warms the realm and every explore kind behind the doorway on a desktop where a compile would block the map's frames", async () => {
  const { order, entered } = enteringTheMap(DESKTOP_ON_WEBGL);
  await entered;
  expect(order).toEqual([
    "troops",
    "realm",
    "explore sites",
    "explore structures",
    "explore armies",
    "explore spire",
    "models settled",
    "compile the view",
  ]);
});

it("leaves the realm and the explore kinds to after the map is interactive where compiles run beside the frames", async () => {
  const { order, entered } = enteringTheMap(PHONE_ON_WEBGPU);
  await entered;
  expect(order).toEqual(["troops", "models settled", "compile the view"]);
});

it("warms nothing behind the doorway on a phone that compiles one shader at a time", async () => {
  const { order, entered } = enteringTheMap(PHONE_ON_WEBGL);
  await entered;
  expect(order).toEqual(["troops", "models settled", "compile the view"]);
});

it("enters the map 10 s after a warm-up step that never ends, as for models that never settle", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const { order, entered } = enteringTheMap(DESKTOP_ON_WEBGL, NEVER_ENDS);
  await vi.advanceTimersByTimeAsync(9_999);
  expect(order).toEqual(["troops", "realm"]);

  await vi.advanceTimersByTimeAsync(1);
  await entered;
  expect(order).toEqual(["troops", "realm", "models timed-out", "compile the view"]);
});

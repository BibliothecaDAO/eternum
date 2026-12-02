import { afterEach, expect, it, vi } from "vitest";

const preparation = vi.hoisted(() => ({ settle: vi.fn() }));
vi.mock("@/three/model-preparation", async (original) => ({
  ...(await original<typeof import("@/three/model-preparation")>()),
  whenModelPreparationSettles: preparation.settle,
}));

const { configManager } = await import("@bibliothecadao/eternum");
const { default: WorldmapScene } = await import("./worldmap");

afterEach(() => vi.restoreAllMocks());

const enterTheMap = async (compilesBlockFrames: boolean) => {
  const order: string[] = [];
  const step = (name: string) => async () => void order.push(name);
  vi.spyOn(configManager, "isFrontier").mockReturnValue(true);
  preparation.settle.mockImplementation(async (_atMostMs: number, afterWork: Promise<unknown>) => {
    await afterWork;
    order.push("models settle");
    return "settled";
  });
  const scene = Object.assign(Object.create(WorldmapScene.prototype), {
    armyManager: { prepareCharacterRuntime: () => order.push("troops"), prewarmExploreModels: step("explore armies") },
    mapSiteManager: { prewarmExploreSites: step("explore sites") },
    structureManager: { prewarmExploreModels: step("explore structures") },
    spireManager: { prewarmExploreModel: step("explore spire") },
    sceneManager: { getSceneByName: () => ({ prepareAhead: () => order.push("realm") }) },
    compilePipelines: Object.assign(async () => void order.push("compile the view"), {
      blocksFrames: () => compilesBlockFrames,
    }),
    explorePrewarmCancelled: false,
    scene: {},
  }) as { waitForEntryModels(): Promise<void> };
  await scene.waitForEntryModels();
  return order;
};

it("warms the realm and every explore kind behind the doorway where a compile would block the map's frames", async () => {
  expect(await enterTheMap(true)).toEqual([
    "troops",
    "realm",
    "explore sites",
    "explore structures",
    "explore armies",
    "explore spire",
    "models settle",
    "compile the view",
  ]);
});

it("leaves the realm and the explore kinds to after the map is interactive where compiles run beside the frames", async () => {
  expect(await enterTheMap(false)).toEqual(["troops", "models settle", "compile the view"]);
});

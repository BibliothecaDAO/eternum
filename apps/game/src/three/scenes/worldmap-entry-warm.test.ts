import { configManager } from "@bibliothecadao/eternum";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { BoxGeometry, Mesh, MeshStandardMaterial, Scene, Vector3 } from "three";
import { afterEach, expect, it, vi } from "vitest";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";
import WorldmapScene from "./worldmap";

const KINDS_OF_CASTER = 4;
const FIRST_DRAW = [
  "compile the view",
  "show the mark of a pick at 3,4",
  "show a troop of each kind at 3,4",
  "draw 0 kinds of shadow",
  "draw 1 kinds of shadow",
  "draw 2 kinds of shadow",
  "draw 3 kinds of shadow",
  "draw 4 kinds of shadow",
  "hide the mark of a pick",
  "hide the troops",
];
const WARM_UP = ["realm", "explore sites", "explore structures", "explore armies", "explore spire"];

const aStart = ({ oneShaderAtATime, isPhone }: { oneShaderAtATime: boolean; isPhone: boolean }) => {
  settleGraphics({
    look: BACKEND_LOOKS[oneShaderAtATime ? "webgl2-fallback" : "webgpu"],
    compilesShadersSynchronously: oneShaderAtATime,
    isPhone,
  });
  useUIStore.setState({ selectedHex: null });
  vi.spyOn(configManager, "isFrontier").mockReturnValue(true);
  const casters = Array.from({ length: KINDS_OF_CASTER }, () => {
    const cutOut = new MeshStandardMaterial({ alphaTest: 0.5 });
    return Object.assign(new Mesh(new BoxGeometry(), cutOut), { castShadow: true });
  });
  const played: string[] = [];
  const plays = (step: string) => async () => void played.push(step);
  const mapSiteManager = { prewarmExploreSites: plays("explore sites") };
  const start = Object.assign(Object.create(WorldmapScene.prototype), {
    sceneManager: { getSceneByName: () => ({ prepareAhead: plays("realm") }) },
    mapSiteManager,
    structureManager: { prewarmExploreModels: plays("explore structures") },
    armyManager: {
      prepareCharacterRuntime: plays("troops"),
      prewarmExploreModels: plays("explore armies"),
      showTroopSamples: ({ x, z }: Vector3) => played.push(`show a troop of each kind at ${x},${z}`),
      hideTroopSamples: () => played.push("hide the troops"),
    },
    spireManager: { prewarmExploreModel: plays("explore spire") },
    compilePipelines: Object.assign(plays("compile the view"), { blocksFrames: () => oneShaderAtATime }),
    getCameraGroundIntersection: () => new Vector3(3, 0, 4),
    selectedHexManager: {
      setPosition: (x: number, z: number) => played.push(`show the mark of a pick at ${x},${z}`),
      resetPosition: () => played.push("hide the mark of a pick"),
    },
    scene: new Scene().add(...casters),
    drawWithShadows: async () => {
      played.push(`draw ${casters.filter(({ layers }) => layers.mask !== 0).length} kinds of shadow`);
      return true;
    },
  }) as { waitForEntryModels(): Promise<void> };
  return { start, played, mapSiteManager };
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it.each([
  { device: "a phone that compiles one shader at a time", oneShaderAtATime: true, isPhone: true, warmUp: ["realm"] },
  { device: "a desktop that compiles one shader at a time", oneShaderAtATime: true, isPhone: false, warmUp: WARM_UP },
  { device: "a desktop that compiles beside the frames", oneShaderAtATime: false, isPhone: false, warmUp: [] },
])("starts on $device with one new kind of shadow a frame", async ({ warmUp, ...device }) => {
  const { start, played } = aStart(device);

  await start.waitForEntryModels();

  expect(played).toEqual(["troops", ...warmUp, ...FIRST_DRAW]);
});

it("draws the map after 10 s when the warm-up never ends", async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const { start, played, mapSiteManager } = aStart({ oneShaderAtATime: true, isPhone: false });
  mapSiteManager.prewarmExploreSites = () => new Promise(() => {});

  const entered = start.waitForEntryModels();
  await vi.advanceTimersByTimeAsync(9_900);
  expect(played).toEqual(["troops", "realm"]);
  await vi.advanceTimersByTimeAsync(200);
  await entered;

  expect(played).toEqual(["troops", "realm", ...FIRST_DRAW]);
});

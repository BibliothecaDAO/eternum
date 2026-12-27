import { TroopType } from "@bibliothecadao/types";
import { Mesh, type Material } from "three";
import { afterEach, expect, it, vi } from "vitest";
import { serveKnight } from "@/testing/serve-knight";
import { shippedShape } from "@/testing/shipped-shape";
import { gltfLoader } from "../utils/gltf-loader";
import { isTripoTroopNodeMaterial } from "../materials/tripo-model-material";
import { HudStage } from "./hud-stage";
import { HUD_SEATS, type HudStageView } from "./hud-stage-view";

afterEach(() => vi.restoreAllMocks());
const map: HudStageView = { slots: [null], aspect: null, dayShare: 0.5, finished: false, quest: true, onMap: true };
const army = { id: 1, category: TroopType.Knight, tired: false, selected: false };
it("centres the shield row, keeps the map at its seat and frees each solid once", async () => {
  const stage = new HudStage();
  await stage.prepare(map, 1440, 900);
  const root = stage.scene.children[0]!;
  const [x, y] = HUD_SEATS.hex.at;
  const hex = root.children.find((child) => child.position.x === x && child.position.y === y - 900);
  expect(hex?.visible).toBe(true);
  expect(root.children.at(-1)?.position.toArray()).toEqual([720, HUD_SEATS.shield.foot - 900, 0]);
  await stage.prepare({ ...map, onMap: false, slots: [null, null] }, 1280, 720);
  expect(hex?.visible).toBe(false);
  expect(root.children.slice(-2).map((child) => child.position.x)).toEqual([592, 688]);
  const releases = new Map<Material | Mesh["geometry"], number>();
  stage.scene.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    for (const resource of [part.geometry, part.material]) {
      if (releases.has(resource)) continue;
      releases.set(resource, 0);
      resource.addEventListener("dispose", () => releases.set(resource, releases.get(resource)! + 1));
    }
  });
  await stage.dispose();
  await stage.dispose();
  expect(stage.scene.children).toHaveLength(0);
  expect(new Set(releases.values())).toEqual(new Set([1]));
});

it("releases a model that arrives after its seat disappears", async () => {
  const stage = new HudStage();
  const { letGo, load } = serveKnight();
  const loading = stage.prepare({ ...map, slots: [army] }, 1440, 900);
  await stage.prepare(map, 1440, 900);
  await loading;
  expect(load).toHaveBeenCalledOnce();
  expect(letGo).toHaveBeenCalledOnce();
  await stage.dispose();
  expect(letGo).toHaveBeenCalledOnce();
});

it("reuses a standing figure when stamina changes and frees it on exit", async () => {
  const stage = new HudStage();
  const { letGo, load } = serveKnight();
  await stage.prepare({ ...map, slots: [army] }, 1440, 900);
  await stage.prepare({ ...map, slots: [{ ...army, tired: true }] }, 1440, 900);
  stage.advance(1 / 60);
  expect(letGo).not.toHaveBeenCalled();
  expect(load).toHaveBeenCalledOnce();
  await stage.dispose();
  expect(letGo).toHaveBeenCalledOnce();
});

it.each(Object.values(TroopType))("keeps the standing troop %s within the portrait budget", async (category) => {
  const stage = new HudStage();
  vi.spyOn(gltfLoader, "loadAsync").mockImplementation((path) => shippedShape("public" + path));
  try {
    await stage.prepare({ ...map, slots: [{ ...army, category }] }, 1440, 900);
    stage.advance(1 / 60);
    let draws = 0;
    let triangles = 0;
    stage.scene.traverseVisible((part) => {
      if (!(part instanceof Mesh) || !isTripoTroopNodeMaterial(part.material)) return;
      draws++;
      triangles += (part.geometry.index?.count ?? part.geometry.getAttribute("position").count) / 3;
    });
    expect(draws).toBe(category === TroopType.Paladin ? 6 : 4);
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThan(5000);
  } finally {
    await stage.dispose();
  }
});

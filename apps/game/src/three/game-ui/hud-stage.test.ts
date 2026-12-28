import { ASPECT_KNIGHT_SKINS, TroopType } from "@bibliothecadao/types";
import { ImageLoader, Mesh, Texture, type CompressedTexture, type Material } from "three";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { afterEach, expect, it, vi } from "vitest";
import { serveKnight } from "@/testing/serve-knight";
import { shippedShape } from "@/testing/shipped-shape";
import { nonEmpty } from "@/testing/non-empty";
import { gltfLoader } from "../utils/gltf-loader";
import { isTripoTroopNodeMaterial } from "../materials/tripo-model-material";
import { SHIELD_LOGO_NODE } from "../characters/clip-troops/shield-logo";
import { TROOP_CLIPS } from "../characters/clip-troops/clip-troop-models";
import { ClipTroopActor } from "../characters/clip-troops/clip-troop-actor";
import { armyFaceRecipe } from "@/ui/features/debug/kit-lab/army-face-recipe";
import { HudStage } from "./hud-stage";
import { HUD_SEATS, type HudStageView } from "./hud-stage-view";

afterEach(() => vi.restoreAllMocks());
const map: HudStageView = { slots: [null], aspect: null, dayShare: 0.5, finished: false, quest: true, onMap: true };
const army = { id: 1, category: TroopType.Knight, skin: undefined, tired: false, selected: false };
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

it("stands an army in the skin it wears on the map, and frees its paint once it is worn no more", async () => {
  const stage = new HudStage();
  const paints = new Map<string, { texture: Texture; freed: boolean }>();
  vi.spyOn(KTX2Loader.prototype, "loadAsync").mockImplementation(async (path) => {
    const paint = { texture: new Texture(), freed: false };
    paint.texture.addEventListener("dispose", () => (paint.freed = true));
    paints.set(path, paint);
    return paint.texture as CompressedTexture;
  });
  vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async (path) => {
    const model = await shippedShape("public" + path);
    model.scene.traverse((part) => {
      if (part instanceof Mesh) part.material.map = new Texture();
    });
    return model;
  });
  const skin = ASPECT_KNIGHT_SKINS[1];
  await stage.prepare({ ...map, slots: [{ ...army, skin }] }, 1440, 900);
  const worn = new Set<Texture | null>();
  stage.scene.traverse((part) => {
    if (part instanceof Mesh && isTripoTroopNodeMaterial(part.material)) worn.add(part.material.map);
  });
  const { body, hood, shield } = skin.textures;
  expect(paints.size).toBe(3);
  for (const file of [body, hood, shield]) expect([...paints.keys()].some((path) => path.includes(file))).toBe(true);
  for (const { texture } of nonEmpty([...paints.values()])) expect(worn).toContain(texture);
  expect(stage.scene.getObjectByName(SHIELD_LOGO_NODE)).toBeUndefined();
  await stage.prepare(map, 1440, 900);
  expect([...paints.values()].map(({ freed }) => freed)).toEqual([true, true, true]);
  await stage.dispose();
});

it("dyes an army of a realm with no Faction in its own side's colour, as its portrait is", async () => {
  const stage = new HudStage();
  serveKnight();
  const dye = vi.spyOn(ClipTroopActor.prototype, "dye");
  await stage.prepare({ ...map, slots: [army] }, 1440, 900);
  expect(dye).toHaveBeenLastCalledWith(
    armyFaceRecipe({ troop: army.category, order: null, aspect: null, skin: undefined }).dye,
  );
  await stage.dispose();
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
  const painter = { clearRect: vi.fn(), drawImage: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(painter as unknown as CanvasRenderingContext2D);
  vi.spyOn(ImageLoader.prototype, "loadAsync").mockResolvedValue({ width: 64, height: 64 } as HTMLImageElement);
  vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async (path) => {
    const model = await shippedShape("public" + path);
    const clips = model.animations.filter(({ tracks, duration }) => tracks.length > 0 && duration > 0);
    expect(clips.map(({ name }) => name)).toEqual([TROOP_CLIPS.rest]);
    return model;
  });
  try {
    await stage.prepare({ ...map, slots: [{ ...army, category }] }, 1440, 900);
    if (category === TroopType.Knight) {
      expect(stage.scene.getObjectByName(SHIELD_LOGO_NODE)?.visible).toBe(false);
      await stage.prepare({ ...map, order: 1, slots: [army] }, 1440, 900);
      expect(stage.scene.getObjectByName(SHIELD_LOGO_NODE)?.visible).toBe(true);
      expect(painter.drawImage).toHaveBeenCalledOnce();
    }
    stage.advance(1 / 60);
    let draws = 0;
    let triangles = 0;
    stage.scene.traverseVisible((part) => {
      if (!(part instanceof Mesh) || (!isTripoTroopNodeMaterial(part.material) && part.name !== SHIELD_LOGO_NODE))
        return;
      draws++;
      triangles += (part.geometry.index?.count ?? part.geometry.getAttribute("position").count) / 3;
    });
    expect(draws).toBeGreaterThan(0);
    expect(draws).toBeLessThanOrEqual(4);
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(8000);
  } finally {
    await stage.dispose();
  }
});

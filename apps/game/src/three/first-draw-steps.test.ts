import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, type Material } from "three";
import { positionLocal } from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { expect, it } from "vitest";
import { drawFirstTimeInSteps, hideUntilPlay, setLayerVisible } from "./first-draw-steps";

const EVERYTHING = ["ground", "wall", "tower", "roof", "tree"];

const meshOf = (name: string, material: Material, castShadow: boolean): Mesh => {
  const mesh = new Mesh(new BoxGeometry(), material);
  return Object.assign(mesh, { name, castShadow });
};

function openingView() {
  const swaying = Object.assign(new MeshStandardNodeMaterial(), { positionNode: positionLocal.add(1) });
  const stone = new MeshStandardMaterial();
  const scene = new Group().add(
    meshOf("ground", new MeshStandardMaterial(), false),
    meshOf("wall", stone, true),
    meshOf("tower", stone, true),
    meshOf("roof", new MeshStandardMaterial(), true),
    meshOf("tree", swaying, true),
  );
  const camera = new PerspectiveCamera();
  const seen = () => scene.children.filter(({ layers }) => layers.test(camera.layers)).map(({ name }) => name);
  return { scene, seen };
}

it("draws what casts no shadow first, then one more kind of caster in each frame", async () => {
  const { scene, seen } = openingView();
  const frames: string[][] = [];

  await drawFirstTimeInSteps(scene, async () => frames.push(seen()) > 0);

  expect(frames).toEqual([
    ["ground"],
    ["ground", "wall", "tower", "roof"],
    ["ground", "wall", "tower", "roof", "tree"],
  ]);
});

it("shows everything at once when no frame is drawn", async () => {
  const { scene, seen } = openingView();
  let asked = 0;

  await drawFirstTimeInSteps(scene, async () => ++asked > 1);

  expect(asked).toBe(1);
  expect(seen()).toEqual(EVERYTHING);
});

it("shows every caster again when a frame fails", async () => {
  const { scene, seen } = openingView();
  const lost = new Error("device lost");

  await expect(drawFirstTimeInSteps(scene, () => Promise.reject(lost))).rejects.toBe(lost);

  expect(seen()).toEqual(EVERYTHING);
});

it("draws what stands out of the camera's view too, and culls again after", async () => {
  const { scene } = openingView();
  const army = Object.assign(meshOf("army", new MeshStandardMaterial(), true), { frustumCulled: true });
  const sky = Object.assign(meshOf("sky", new MeshStandardMaterial(), false), { frustumCulled: false });
  scene.add(army, sky);
  const culled: boolean[] = [];

  await drawFirstTimeInSteps(scene, async () => culled.push(army.frustumCulled, sky.frustumCulled) > 0);

  expect(new Set(culled)).toEqual(new Set([false]));
  expect([army.frustumCulled, sky.frustumCulled]).toEqual([true, false]);
});

it("takes one frame for a view whose every kind of shadow was drawn before, and a step more for a new one", async () => {
  const { scene, seen } = openingView();
  await drawFirstTimeInSteps(scene, async () => true);
  const frames: string[][] = [];
  const draw = async () => frames.push(seen()) > 0;

  await drawFirstTimeInSteps(scene, draw);
  expect(frames.splice(0)).toEqual([EVERYTHING]);

  scene.add(meshOf("gate", new MeshStandardMaterial({ alphaTest: 0.5 }), true));
  await drawFirstTimeInSteps(scene, draw);
  expect(frames).toEqual([EVERYTHING, [...EVERYTHING, "gate"]]);
});

it("draws the empty order layers once behind the doorway and restores them on a missed frame", async () => {
  const scene = new Group();
  const routes = new Group();
  const trail = meshOf("trail", new MeshStandardMaterial(), false);
  const other = meshOf("other", new MeshStandardMaterial(), false);
  other.visible = false;
  scene.add(routes.add(trail), other);
  hideUntilPlay(routes);
  hideUntilPlay(trail);
  const shots: string[][] = [];
  const draw = async (ready: boolean) =>
    drawFirstTimeInSteps(scene, async () => {
      const seen: string[] = [];
      scene.traverseVisible((node) => {
        if (node instanceof Mesh) seen.push(node.name);
      });
      shots.push(seen);
      return ready;
    });
  await draw(false);
  expect(routes.visible).toBe(false);
  expect(trail.visible).toBe(false);
  await draw(true);
  expect(trail.visible).toBe(false);
  await draw(true);
  expect(shots).toEqual([["trail"], ["trail"], []]);
});

it.each([true, false])("keeps a path ordered during the covered frame when it draws = %s", async (drawn) => {
  const scene = new Group();
  const routes = new Group();
  const mark = meshOf("mark", new MeshStandardMaterial(), false);
  const trail = meshOf("trail", new MeshStandardMaterial(), false);
  scene.add(routes.add(mark, trail));
  for (const layer of [routes, mark, trail]) hideUntilPlay(layer);
  await drawFirstTimeInSteps(scene, async () => {
    setLayerVisible(routes, true);
    setLayerVisible(mark, true);
    return drawn;
  });
  expect([routes.visible, mark.visible, trail.visible]).toEqual([true, true, false]);
});

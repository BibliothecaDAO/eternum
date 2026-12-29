import { WORLDMAP_CAMERA_ZOOM, resolveWorldmapCameraPitchDegrees } from "../scenes/worldmap-camera-view-profile";
import { SnowTracks } from "./snow-tracks";
import { GroundContacts } from "./ground-contacts";
import { BiomeTypeToId } from "@bibliothecadao/types/terrain";
import { BiomeType } from "@bibliothecadao/types";
import {
  DirectionalLight,
  Group,
  type InstancedMesh,
  Matrix4,
  Vector3,
  Mesh,
  PerspectiveCamera,
  type MeshStandardMaterial,
} from "three";
import { afterEach, expect, it, vi } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { shippedShape } from "@/testing/shipped-shape";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { TerrainPropView } from "./terrain-prop-view";
import type { TerrainCellInput, TerrainSurfaceSample } from "./terrain-types";
import { TerrainWildlife } from "./terrain-wildlife";

afterEach(() => vi.restoreAllMocks());

const FRAME = 1 / 30;
const MEADOW = Array.from({ length: 400 }, (_, index) => ({
  biome: BiomeType.Grassland,
  col: index % 20,
  row: Math.floor(index / 20),
  occupied: false,
  previewBiome: null,
})) as unknown as TerrainCellInput[];
const LEVEL = { biome: BiomeType.Grassland, height: 0.2, normal: [0, 1, 0] } as unknown as TerrainSurfaceSample;

const loadShippedAnimals = () =>
  vi
    .spyOn(gltfLoader, "loadAsync")
    .mockImplementation((path) => shippedShape(`public/${path.replace(/^.*?(?=models\/)/, "").replace(/\?.*$/, "")}`));
const meadowAnimals = () => {
  const asked = loadShippedAnimals();
  const wildlife = new TerrainWildlife(
    () => LEVEL,
    () => {},
  );
  wildlife.sync(MEADOW, []);
  return { asked, wildlife };
};

it("asks for no animal while they are kept away, then fades them all in together once each stands", async () => {
  const { asked, wildlife } = meadowAnimals();
  wildlife.keepAway();
  for (let frame = 0; frame < 30; frame += 1) wildlife.update(FRAME);
  expect(asked).not.toHaveBeenCalled();
  expect(wildlife.getStats()).toMatchObject({ count: 0, loaded: 0, fadedIn: 0 });

  wildlife.letIn();
  await vi.waitFor(() => {
    wildlife.update(0);
    const { count, loaded } = wildlife.getStats();
    expect(count).toBeGreaterThan(1);
    expect(loaded).toBe(count);
  });
  const stood = performance.now();
  const shownAfter = (milliseconds: number) => {
    vi.spyOn(performance, "now").mockReturnValue(stood + milliseconds);
    wildlife.update(FRAME);
    return wildlife.getStats().fadedIn;
  };
  expect(shownAfter(0)).toBeLessThan(0.1);
  expect(shownAfter(750)).toBeCloseTo(0.5, 1);
  expect(shownAfter(1_600)).toBe(1);
  wildlife.dispose();
});

it("shows animals nobody kept away as soon as they stand", async () => {
  const { wildlife } = meadowAnimals();
  await wildlife.load();
  const { count, loaded, fadedIn } = wildlife.getStats();
  expect([loaded > 1, loaded === count, fadedIn]).toEqual([true, true, 1]);
  wildlife.dispose();
});

it("draws the striped herds in their own quiet tone, so they stand behind the armies", async () => {
  const { wildlife } = meadowAnimals();
  await wildlife.load();
  const colours = new Set<string>();
  wildlife.object3d.traverse((object) => {
    if (object instanceof Mesh) colours.add((object.material as MeshStandardMaterial).color.toArray().join());
  });
  expect([...colours]).toEqual(["0.6,0.58,0.46"]);
  wildlife.dispose();
});

it("moves and draws only the animals in the picture, and has the others stand where they walked to once it turns to them", async () => {
  const { wildlife } = meadowAnimals();
  await wildlife.load();
  const looking = (camera: PerspectiveCamera) => {
    const view = new TerrainPropView();
    view.lookFrom(camera, new DirectionalLight());
    wildlife.update(FRAME, view);
    return wildlife.object3d.children.length;
  };
  const { creatures, count } = wildlife.getStats();
  const [first] = nonEmpty(creatures);
  const above = new PerspectiveCamera(20, 1, 0.1, 60);
  above.position.set(first!.x, 12, first!.z);
  above.lookAt(first!.x, 0, first!.z);
  const away = above.clone();
  away.lookAt(first!.x, 60, first!.z);

  expect(looking(away)).toBe(0);
  for (let frame = 0; frame < 60; frame += 1) looking(away);
  const seen = looking(above);
  expect(seen).toBeGreaterThan(0);
  expect(seen).toBeLessThan(count);
  const walked = wildlife.getStats().creatures.find(({ id }) => id === first!.id)!;
  const drawn = wildlife.object3d.children.find(({ name }) => name.endsWith(`:${first!.id}`))!;
  expect([drawn.position.x, drawn.position.z]).toEqual([walked.x, walked.z]);
  wildlife.update(FRAME);
  expect(wildlife.object3d.children).toHaveLength(count);
  wildlife.dispose();
});

it("puts one soft mark on the slope under each visible moose through its walk, even with no sun", async () => {
  loadShippedAnimals();
  const slope = new Vector3(0, 1, 0.2).normalize();
  const ground = (_x: number, z: number): TerrainSurfaceSample => ({
    height: 0.2 - z * 0.2,
    normal: [slope.x, slope.y, slope.z],
    biome: BiomeType.Taiga,
  });
  const animals = new TerrainWildlife(ground, () => {});
  const parent = new Group();
  const contacts = new GroundContacts(parent, ground);
  animals.sync(
    MEADOW.map((cell) => ({ ...cell, biome: BiomeType.Taiga })),
    [],
  );
  await animals.load();
  const batch = parent.children[0] as InstancedMesh;
  const sun = new DirectionalLight();
  const pose = new Matrix4();
  const position = new Vector3();
  const animalsAtStart = animals.getStats().creatures;
  expect(animalsAtStart.length).toBeGreaterThan(1);
  for (const light of [false, true]) {
    sun.castShadow = light;
    for (let i = 0; i < 60; i++) {
      contacts.begin(null, sun);
      animals.update(FRAME, null, contacts);
      contacts.finish();
    }
    const shown = animals.object3d.children;
    expect(batch.count).toBe(shown.length);
    expect(batch.visible).toBe(true);
    expect(batch.castShadow).toBe(false);
    expect(batch.instanceColor!.getX(0)).toBeCloseTo(1);
    for (const [index, root] of nonEmpty(shown.entries())) {
      expect(root.name).toMatch(/^biome-creature:moose:/);
      root.traverse((node) => expect(node.castShadow).toBe(false));
      batch.getMatrixAt(index, pose);
      position.setFromMatrixPosition(pose);
      expect(position.x).toBeCloseTo(root.position.x, 4);
      expect(position.z).toBeCloseTo(root.position.z, 4);
      expect(position.y).toBeCloseTo(ground(position.x, position.z).height + 0.01, 4);
      const long = new Vector3().setFromMatrixColumn(pose, 2);
      expect(long.length()).toBeGreaterThan(new Vector3().setFromMatrixColumn(pose, 0).length());
      expect(long.normalize().dot(root.getWorldDirection(position))).toBeCloseTo(1);
      expect(long.dot(slope)).toBeCloseTo(0);
    }
  }
  expect(animals.getStats().creatures.some(({ x }, i) => x !== animalsAtStart[i]?.x)).toBe(true);
  animals.sync([], []);
  contacts.begin(null);
  animals.update(FRAME, null, contacts);
  contacts.finish();
  expect(batch.visible).toBe(false);
  contacts.dispose();
  animals.dispose();
});

function watchSnow(x: number, z: number) {
  const camera = new PerspectiveCamera(38, 1, 0.1, 100);
  const view = new TerrainPropView();
  const aim = (distance: number) => {
    const pitch = (resolveWorldmapCameraPitchDegrees(distance) * Math.PI) / 180;
    camera.position.set(x, distance * Math.sin(pitch), z + distance * Math.cos(pitch));
    camera.lookAt(x, 0, z);
    view.lookFrom(camera, new DirectionalLight());
  };
  aim(WORLDMAP_CAMERA_ZOOM.defaultDistance);
  return { view, aim };
}

it.each([BiomeType.Taiga, BiomeType.Snow, BiomeType.Tundra])(
  "leaves tracks only on visible snow near walking animals in %s",
  async (biome) => {
    loadShippedAnimals();
    const wildlife = new TerrainWildlife(
      () => ({ ...LEVEL, biome }),
      () => {},
    );
    const cells = MEADOW.map((cell) => ({ ...cell, biome }));
    wildlife.sync(cells, []);
    await wildlife.load();
    const [first] = nonEmpty(wildlife.getStats().creatures);
    const { view, aim } = watchSnow(first!.x, first!.z);
    for (let i = 0; i < 240; i++) wildlife.update(FRAME, view);
    const tracks = wildlife.object3d.getObjectByName("snow-tracks") as InstancedMesh;
    expect(tracks.visible).toBe(true);
    expect(tracks.count).toBeGreaterThan(1);
    const stamps = tracks.geometry.getAttribute("stamp");
    const sampled = Array.from({ length: tracks.count }, (_, index) => stamps.getZ(index));
    expect(new Set(sampled)).toEqual(new Set([BiomeTypeToId[biome]]));
    aim(WORLDMAP_CAMERA_ZOOM.maxDistance);
    wildlife.update(FRAME, view);
    expect(tracks.visible).toBe(false);
    aim(WORLDMAP_CAMERA_ZOOM.minDistance);
    wildlife.update(0, view);
    expect(tracks.visible).toBe(true);
    wildlife.sync(
      cells.map((cell) => ({ ...cell, underMist: true })),
      [],
    );
    wildlife.update(0, view);
    expect(tracks.visible).toBe(false);
    wildlife.dispose();
  },
);

it("never marks grass even during an entire walk", async () => {
  const { wildlife } = meadowAnimals();
  await wildlife.load();
  const [first] = nonEmpty(wildlife.getStats().creatures);
  const { view } = watchSnow(first!.x, first!.z);
  for (let i = 0; i < 240; i++) wildlife.update(FRAME, view);
  const walked = wildlife.getStats().creatures.find((animal) => animal.id === first!.id)!;
  expect(Math.hypot(walked.x - first!.x, walked.z - first!.z)).toBeGreaterThan(0.01);
  expect(wildlife.object3d.getObjectByName("snow-tracks")).toBeUndefined();
  wildlife.dispose();
});

it("retires the newest track alone on lost ground and the older one after five seconds", () => {
  const tracks = new SnowTracks();
  const { view } = watchSnow(0, 0);
  const root = new Group();
  tracks.land("hoof", root, 0, 0, 0.1, LEVEL);
  tracks.advance(1, view);
  tracks.land("paw", root, 1, 0, 0.1, LEVEL);
  tracks.retain((x) => x === 0);
  tracks.advance(3, view);
  expect(tracks.mesh.visible).toBe(true);
  tracks.advance(1, view);
  expect(tracks.mesh.visible).toBe(false);
  expect(tracks.mesh.count).toBe(0);
  tracks.dispose();
});

it("projects a walker even with sun shadows enabled from the feet away from the sun, doubling its reach with height", () => {
  const parent = new Group();
  const contacts = new GroundContacts(parent, () => LEVEL);
  const sun = new DirectionalLight();
  sun.position.set(-1, 1, 0);
  sun.castShadow = true;
  const root = new Group();
  const batch = parent.children[0] as InstancedMesh;
  const pose = new Matrix4();
  contacts.begin(null, sun);
  for (const height of [1, 2]) contacts.walker(root, 0.5, 1, height, 1);
  root.position.x = 4;
  contacts.walker(root, 0.5, 1, 2, 1);
  contacts.finish();
  expect(batch.count).toBe(3);
  for (const i of [0, 1]) {
    batch.getMatrixAt(i, pose);
    const x = pose.elements[12],
      radius = pose.elements[8] / 2;
    expect(x - radius).toBeCloseTo(-0.1);
    expect(x + radius).toBeCloseTo(i + 1);
    expect(pose.elements[14]).toBe(0);
    expect(batch.instanceColor!.getY(i)).toBe(1);
  }
  batch.getMatrixAt(2, pose);
  expect(pose.elements[12] - pose.elements[8] / 2).toBeCloseTo(3.9);
  expect(batch.instanceColor!.getY(2)).toBe(1);
  contacts.dispose();
});

it("keeps the entire projected mark on a downhill slope even when a low sun caps its length", () => {
  const parent = new Group();
  const slope = new Vector3(0.3, 1, 0).normalize();
  const contacts = new GroundContacts(parent, () => ({ ...LEVEL, normal: [slope.x, slope.y, 0] }));
  const sun = new DirectionalLight();
  sun.position.set(-1, 0.4, 0);
  contacts.begin(null, sun);
  contacts.walker(new Group(), 0.5, 1, 0.9, 1);
  contacts.finish();
  const pose = new Matrix4();
  (parent.children[0] as InstancedMesh).getMatrixAt(0, pose);
  for (const z of [-0.5, 0.5]) {
    const edge = new Vector3(0, 0, z).applyMatrix4(pose);
    expect(edge.y).toBeCloseTo(LEVEL.height - 0.3 * edge.x + 0.01, 5);
  }
  contacts.dispose();
});

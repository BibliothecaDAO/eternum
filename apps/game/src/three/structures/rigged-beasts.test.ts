import { beastOfModel } from "@bibliothecadao/types";
import {
  AnimationClip,
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  NumberKeyframeTrack,
  PerspectiveCamera,
  PointLight,
  Scene,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FrostedStandardNodeMaterial } from "@/three/effects/game-map-material-library";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { worldYawBetween } from "@/three/utils/unit-facing";
import { FRONTIER_BEASTS, RIGGED_FRONTIER_BEAST_SPECIES, type RiggedBeastSpecies } from "./frontier-beast";
import {
  RIGGED_BEAST_LIST,
  RIGGED_BEAST_SPECS,
  RiggedBeastLayer,
  riggedBeastCatalogName,
  riggedBeastHeight,
  riggedBeastRenderScale,
  type RiggedBeastSpec,
} from "./rigged-beasts";

function makeRiggedGltf(species: RiggedBeastSpecies): GLTF {
  const root = new Group();
  const rootBone = new Bone();
  rootBone.name = "mixamorigHips";
  const spec: RiggedBeastSpec = RIGGED_BEAST_SPECS[species];
  const bones: Bone[] = [rootBone];

  const attachBone = (name: string) => {
    if (bones.some((bone) => bone.name === name)) return;
    const bone = new Bone();
    bone.name = name;
    bone.position.set(0, 0.5, 0);
    rootBone.add(bone);
    bones.push(bone);
  };
  if (spec.attack.kind !== "blow") attachBone(spec.attack.bone);
  if (spec.aura) attachBone(spec.aura.bone);

  const geometry = new BoxGeometry(0.4, 0.8, 0.4);
  const count = geometry.getAttribute("position").count;
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) weights[i * 4] = 1;
  geometry.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));

  const material = new MeshStandardMaterial({ transparent: true, depthWrite: false });
  const mesh = new SkinnedMesh(geometry, material);
  mesh.add(rootBone);
  mesh.bind(new Skeleton(bones));
  root.add(mesh);

  const clip = (name: string, duration: number) =>
    new AnimationClip(name, duration, [new NumberKeyframeTrack("mixamorigHips.position[1]", [0, duration], [0, 0.1])]);
  const fallingDeath = new AnimationClip("death", 3, [
    new VectorKeyframeTrack("mixamorigHips.position", [0, 1, 2, 3], [0, 1, 0, 0, 1, 0, 0, 0.05, 0, 0, 0, 0]),
  ]);

  return {
    scene: root,
    animations: [clip("idle", 2), clip("attack", 2.4), clip("hit", 1.2), fallingDeath],
  } as unknown as GLTF;
}

function mountedIds(layer: RiggedBeastLayer): number[] {
  const ids: number[] = [];
  layer.forEachMountedEntityId((id) => ids.push(id));
  return ids;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("rigged Frontier beasts runtime", () => {
  it("maps every rigged species from the catalog with positive scale and height", () => {
    expect(RIGGED_BEAST_LIST.map((spec) => spec.species).sort()).toEqual([...RIGGED_FRONTIER_BEAST_SPECIES].sort());
    for (const spec of RIGGED_BEAST_LIST) {
      const row = beastOfModel(spec.species);
      expect(spec.path).toBe(FRONTIER_BEASTS[spec.species].path);
      expect(riggedBeastCatalogName(spec.species)).toBe(row.name);
      expect(riggedBeastRenderScale(spec.species, row.scale)).toBeGreaterThan(0);
      expect(riggedBeastHeight(spec.species, row.scale)).toBeGreaterThan(0.5);
    }
  });

  it("prewarms all rigged species, depth materials and VFX pipelines through PipelineCompiler", async () => {
    const loadSpy = vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async (path: string) => {
      const match = RIGGED_BEAST_LIST.find((spec) => spec.path === path);
      if (!match) throw new Error(`Unexpected path ${path}`);
      return makeRiggedGltf(match.species);
    });
    const compilePipelines = vi.fn(async () => {});
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, {
      getCamera: () => camera,
      compilePipelines,
    });

    await layer.prewarmAll();

    expect(loadSpy).toHaveBeenCalledTimes(RIGGED_FRONTIER_BEAST_SPECIES.length);
    for (const species of RIGGED_FRONTIER_BEAST_SPECIES) {
      expect(layer.hasSpecies(species)).toBe(true);
    }
    expect(compilePipelines).toHaveBeenCalledTimes(RIGGED_FRONTIER_BEAST_SPECIES.length * 4 + 1);
    layer.dispose();
  });

  it("applies depth-layer glow materials on Veil/Hollow/Deep mounts and restores base material on Surface", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("golem"));
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, {
      getCamera: () => camera,
      compilePipelines: async () => {},
    });

    await layer.ensureSpecies("golem");
    const depthMaterials = new Set<unknown>();
    for (const depth of [1, 2, 3] as const) {
      layer.mount(10, {
        species: "golem",
        position: new Vector3(0, 0, 0),
        rotationY: 0,
        catalogScale: beastOfModel("golem").scale,
        layer: depth,
      });
      const mesh = layer.group.children[0].children.find((child) => child instanceof Mesh) as Mesh;
      expect(mesh.material).toBeInstanceOf(FrostedStandardNodeMaterial);
      depthMaterials.add(mesh.material);
    }
    expect(depthMaterials.size).toBe(3);

    layer.mount(10, {
      species: "golem",
      position: new Vector3(0, 0, 0),
      rotationY: 0,
      catalogScale: beastOfModel("golem").scale,
      layer: 0,
    });
    const mesh = layer.group.children[0].children.find((child) => child instanceof Mesh) as Mesh;
    expect(mesh.material).toBeInstanceOf(MeshStandardMaterial);
    layer.dispose();
  });

  it("drives concurrent Wyvern fire breaths on independent channels without stomping each other", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("wyvern"));
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, {
      getCamera: () => camera,
      compilePipelines: async () => {},
    });

    await layer.ensureSpecies("wyvern");
    layer.mount(1, {
      species: "wyvern",
      position: new Vector3(-6, 0, 0),
      rotationY: 0,
      catalogScale: beastOfModel("wyvern").scale,
      layer: 0,
    });
    layer.mount(2, {
      species: "wyvern",
      position: new Vector3(6, 0, 0),
      rotationY: 0,
      catalogScale: beastOfModel("wyvern").scale,
      layer: 0,
    });

    expect(layer.triggerCombat(1, { targetPosition: new Vector3(-6, 0, 4), defeated: false })).toBe(true);
    expect(layer.triggerCombat(2, { targetPosition: new Vector3(6, 0, 4), defeated: false })).toBe(true);

    layer.mount(1, {
      species: "wyvern",
      position: new Vector3(-6, 0, 0),
      rotationY: 0,
      catalogScale: beastOfModel("wyvern").scale,
      layer: 0,
    });

    layer.update(1.0);
    const effectsRoot = scene.getObjectByName("rigged-beast-effects")!;
    const activeJets = effectsRoot.children.filter(
      (child) => child.type === "Group" && child.visible && child.children.some((part) => part.renderOrder === 32),
    );
    expect(activeJets).toHaveLength(2);
    expect(activeJets[0].position.x).not.toBeCloseTo(activeJets[1].position.x, 1);
    layer.dispose();
  });

  it("makes the renderer forget every part of a beast's clone when it leaves the map", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("wyvern"));
    const scene = new Scene();
    const layer = new RiggedBeastLayer(scene, {
      getCamera: () => new PerspectiveCamera(),
      compilePipelines: async () => {},
    });
    await layer.ensureSpecies("wyvern");
    const before = new Set<string>();
    scene.traverse((part) => before.add(part.uuid));
    layer.mount(1, {
      species: "wyvern",
      position: new Vector3(0, 0, 0),
      rotationY: 0,
      catalogScale: beastOfModel("wyvern").scale,
      layer: 0,
    });
    const clone: string[] = [];
    const forgotten = new Set<string>();
    scene.traverse((part) => {
      if (before.has(part.uuid)) return;
      clone.push(part.uuid);
      part.addEventListener("dispose" as never, () => forgotten.add(part.uuid));
    });

    layer.unmount(1);

    expect(clone.length).toBeGreaterThan(1);
    expect([...forgotten].sort()).toEqual(clone.sort());
  });

  it("plays its hit when struck and still standing, and one of its attack clips, picked at random, when it attacks", async () => {
    const marked = (name: string, mark: number) =>
      new AnimationClip(name, 1.5, [new NumberKeyframeTrack("mixamorigHips.position[y]", [0, 1.5], [mark, mark])]);
    const clips = { idle: 0, attack: 1, attack_2: 2, attack_3: 3, hit: 4, death: 5 };
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => ({
      ...makeRiggedGltf("troll"),
      animations: Object.entries(clips).map(([name, mark]) => marked(name, mark)),
    }));
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, { getCamera: () => camera, compilePipelines: async () => {} });
    await layer.ensureSpecies("troll");
    layer.mount(1, {
      species: "troll",
      position: new Vector3(0, 0, 0),
      rotationY: 0,
      catalogScale: beastOfModel("troll").scale,
      layer: 0,
    });
    const playing = () => Math.round(layer.group.children[0].getObjectByName("mixamorigHips")!.position.y);
    const after = (combat: { defeated: boolean; struck?: boolean }) => {
      layer.triggerCombat(1, { targetPosition: new Vector3(0, 0, 4), ...combat });
      layer.update(0.5);
      const shown = playing();
      layer.update(3);
      return shown;
    };
    const random = vi.spyOn(Math, "random");

    expect(after({ defeated: false, struck: true })).toBe(clips.hit);
    expect(
      [0, 0.5, 0.9].map((roll) => {
        random.mockReturnValue(roll);
        return after({ defeated: false });
      }),
    ).toEqual([clips.attack, clips.attack_2, clips.attack_3]);
    layer.dispose();
  });

  it("lights a Wyvern's breath with the light its layer put in the scene when made, so no lit material is rebuilt when a beast shows or fights", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("wyvern"));
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, { getCamera: () => camera, compilePipelines: async () => {} });
    const wyvern = {
      species: "wyvern" as const,
      position: new Vector3(0, 0, 0),
      rotationY: 0,
      catalogScale: beastOfModel("wyvern").scale,
      layer: 0 as const,
    };
    const visibleLights = () => {
      const lights: PointLight[] = [];
      scene.traverseVisible((node) => {
        if (node instanceof PointLight) lights.push(node);
      });
      return lights;
    };
    const play = (seconds: number) => {
      for (let frame = 0; frame < seconds * 60; frame += 1) layer.update(1 / 60);
    };
    const made = visibleLights();
    await layer.ensureSpecies("wyvern");
    layer.mount(1, wyvern);
    layer.triggerCombat(1, { targetPosition: new Vector3(0, 0, 4), defeated: false });
    play(5);
    const before = visibleLights();

    layer.triggerCombat(1, { targetPosition: new Vector3(0, 0, 4), defeated: false });
    play(1);
    const breathing = visibleLights();
    const breathIntensity = breathing[0]?.intensity;
    play(5);
    const after = visibleLights();
    layer.setVisible(false);

    expect(made).toHaveLength(1);
    expect(before).toEqual(made);
    expect(before[0].intensity).toBe(0);
    expect(breathing).toEqual(before);
    expect(breathIntensity).toBeGreaterThan(0);
    expect(after).toEqual(before);
    expect(after[0].intensity).toBe(0);
    expect(visibleLights()).toEqual(before);
    layer.dispose();
  });

  it("keeps a defeated beast standing, through its site's removal, until the blow lands, then lets it fall", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("wyvern"));
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, {
      getCamera: () => camera,
      compilePipelines: async () => {},
    });
    await layer.ensureSpecies("wyvern");
    layer.mount(42, {
      species: "wyvern",
      position: new Vector3(4, 0, 4),
      rotationY: 0,
      catalogScale: beastOfModel("wyvern").scale,
      layer: 0,
    });
    let landBlow = () => {};
    const blow = new Promise<void>((landed) => (landBlow = landed));
    expect(layer.triggerCombat(42, { targetPosition: new Vector3(0, 0, 4), defeated: true, fallsAt: blow })).toBe(true);
    layer.unmount(42);
    expect(mountedIds(layer)).toEqual([]);
    layer.update(5);
    expect(layer.group.children).toHaveLength(1);
    landBlow();
    await new Promise((settled) => setTimeout(settled, 0));
    layer.update(2.9);
    expect(layer.group.children).toHaveLength(1);
    layer.update(0.2);
    expect(layer.group.children).toHaveLength(0);
    layer.dispose();
  });

  it("has a beast that wounded its attacker strike back once the blow lands and fall after, and one that did not fall at the blow", async () => {
    const marked = (name: string, mark: number) =>
      new AnimationClip(name, 1.5, [new NumberKeyframeTrack("mixamorigHips.position[y]", [0, 1.5], [mark, mark])]);
    const clips = { idle: 0, attack: 1, hit: 4, death: 5 };
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => ({
      ...makeRiggedGltf("troll"),
      animations: Object.entries(clips).map(([name, mark]) => marked(name, mark)),
    }));
    const layer = new RiggedBeastLayer(new Scene(), {
      getCamera: () => new PerspectiveCamera(),
      compilePipelines: async () => {},
    });
    await layer.ensureSpecies("troll");
    const fight = async (strikesBack: boolean) => {
      layer.mount(1, {
        species: "troll",
        position: new Vector3(0, 0, 0),
        rotationY: 0,
        catalogScale: beastOfModel("troll").scale,
        layer: 0,
      });
      const shown: Array<number | "fell"> = [];
      const playing = () => Math.round(layer.group.children[0].getObjectByName("mixamorigHips")!.position.y);
      let landBlow = () => {};
      const blow = new Promise<void>((landed) => (landBlow = landed));
      layer.triggerCombat(1, {
        targetPosition: new Vector3(0, 0, 4),
        defeated: true,
        fallsAt: blow,
        strikesBack,
        onFall: () => shown.push("fell"),
      });
      layer.update(0.5);
      shown.push(playing());
      landBlow();
      await new Promise((settled) => setTimeout(settled, 0));
      layer.update(0.5);
      shown.push(playing());
      layer.update(1.5);
      layer.update(0.5);
      shown.push(playing());
      layer.unmount(1);
      layer.update(3);
      return shown;
    };

    expect(await fight(true)).toEqual([clips.idle, clips.attack, "fell", clips.death]);
    expect(await fight(false)).toEqual([clips.attack, "fell", clips.death, clips.death]);
    layer.dispose();
  });

  it("ends a defeated beast's coming fall when the map is hidden before the blow lands", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("wyvern"));
    const layer = new RiggedBeastLayer(new Scene(), {
      getCamera: () => new PerspectiveCamera(),
      compilePipelines: async () => {},
    });
    await layer.ensureSpecies("wyvern");
    layer.mount(42, {
      species: "wyvern",
      position: new Vector3(4, 0, 4),
      rotationY: 0,
      catalogScale: beastOfModel("wyvern").scale,
      layer: 0,
    });
    let landBlow = () => {};
    const blow = new Promise<void>((landed) => (landBlow = landed));
    layer.triggerCombat(42, { targetPosition: new Vector3(0, 0, 4), defeated: true, fallsAt: blow });
    layer.unmount(42);
    layer.setVisible(false);
    expect(layer.group.children).toHaveLength(0);
    landBlow();
    await new Promise((settled) => setTimeout(settled, 0));
    layer.setVisible(true);
    layer.update(1);
    expect(layer.group.children).toHaveLength(0);
    layer.dispose();
  });

  it("mounts animated instances, faces combat targets, plays death across unmount, and culls offscreen", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("wyvern"));
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, {
      getCamera: () => camera,
      compilePipelines: async () => {},
    });

    await layer.ensureSpecies("wyvern");
    expect(
      layer.mount(42, {
        species: "wyvern",
        position: new Vector3(4, 0, 4),
        rotationY: 0,
        catalogScale: beastOfModel("wyvern").scale,
        layer: 0,
      }),
    ).toBe(true);
    expect(mountedIds(layer)).toEqual([42]);
    expect(layer.group.children).toHaveLength(1);
    expect(layer.group.children[0].rotation.y).toBe(0);

    const attackerPos = new Vector3(10, 0, 4);
    expect(layer.triggerCombat(42, { targetPosition: attackerPos, defeated: false })).toBe(true);
    expect(layer.group.children[0].rotation.y).toBeCloseTo(worldYawBetween(new Vector3(4, 0, 4), attackerPos), 3);

    const directions = [
      new Vector3(4, 0, 10),
      new Vector3(-2, 0, 4),
      new Vector3(4, 0, -2),
      new Vector3(4 + Math.sqrt(3), 0, 5),
    ];
    for (const target of directions) {
      expect(layer.triggerCombat(42, { targetPosition: target, defeated: false })).toBe(true);
      expect(layer.group.children[0].rotation.y).toBeCloseTo(worldYawBetween(new Vector3(4, 0, 4), target), 3);
    }

    const lastTarget = directions[directions.length - 1];
    const lastYaw = worldYawBetween(new Vector3(4, 0, 4), lastTarget);
    layer.update(0.5);
    expect(layer.group.children[0].rotation.y).toBeCloseTo(lastYaw, 3);
    expect(
      layer.mount(42, {
        species: "wyvern",
        position: new Vector3(4, 0, 4),
        rotationY: 0,
        catalogScale: beastOfModel("wyvern").scale,
        layer: 0,
      }),
    ).toBe(true);
    expect(layer.group.children[0].rotation.y).toBeCloseTo(lastYaw, 3);

    layer.update(3.0);
    expect(layer.group.children[0].rotation.y).toBeCloseTo(0, 3);
    expect(
      layer.mount(42, {
        species: "wyvern",
        position: new Vector3(4, 0, 4),
        rotationY: 0,
        catalogScale: beastOfModel("wyvern").scale,
        layer: 0,
      }),
    ).toBe(true);
    expect(layer.group.children[0].rotation.y).toBeCloseTo(0, 3);

    layer.triggerCombat(42, { targetPosition: attackerPos, defeated: false });
    expect(layer.group.children[0].rotation.y).toBeCloseTo(worldYawBetween(new Vector3(4, 0, 4), attackerPos), 3);
    layer.update(3.0, {
      cameraPosition: new Vector3(4, 10, 14),
      maxDistance: 60,
      visibilityManager: {
        isPointVisible: () => false,
        isBoxVisible: () => false,
      } as never,
    });
    expect(layer.group.children[0].rotation.y).toBeCloseTo(0, 3);

    layer.update(0.1, {
      cameraPosition: new Vector3(4, 10, 14),
      maxDistance: 60,
      visibilityManager: {
        isPointVisible: () => true,
        isBoxVisible: () => true,
      } as never,
    });

    expect(layer.triggerCombat(42, { targetPosition: attackerPos, defeated: true })).toBe(true);
    layer.unmount(42);
    expect(mountedIds(layer)).toEqual([]);
    expect(layer.group.children).toHaveLength(1);

    layer.update(3.5);
    expect(layer.group.children).toHaveLength(0);
    layer.dispose();
  });
});

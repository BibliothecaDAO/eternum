import { markWorldInteractive } from "@/game-entry/world-interactive";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import { ShadowRefreshPolicy } from "@/three/shadow-refresh-policy";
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
  type Object3D,
  PerspectiveCamera,
  PointLight,
  Scene,
  Skeleton,
  SkinnedMesh,
  Texture,
  Uint16BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { worldYawBetween } from "@/three/utils/unit-facing";
import { nonEmpty } from "@/testing/non-empty";
import { FRONTIER_BEASTS, FRONTIER_BEAST_SPECIES, type FrontierSpecies } from "./frontier-beast";
import {
  RIGGED_BEAST_SPECS,
  RiggedBeastActor,
  RiggedBeastLayer,
  riggedBeastCatalogName,
  riggedBeastHeight,
  riggedBeastRenderScale,
  type RiggedBeastSpec,
} from "./rigged-beasts";

function makeRiggedGltf(species: FrontierSpecies): GLTF {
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
  if ("bone" in spec.attack) attachBone(spec.attack.bone);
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
    new AnimationClip(name, duration, [new NumberKeyframeTrack("mixamorigHips.position[y]", [0, duration], [0, 0.1])]);
  const fallingDeath = new AnimationClip("death", 3, [
    new VectorKeyframeTrack("mixamorigHips.position", [0, 1, 2, 3], [0, 1, 0, 0, 1, 0, 0, 0.05, 0, 0, 0, 0]),
  ]);

  return {
    scene: root,
    animations: [clip("idle", 2), clip("attack", 2.4), clip("hit", 1.2), fallingDeath],
  } as unknown as GLTF;
}

function strikeAt(layer: RiggedBeastLayer, entityId: number, foe: Vector3): boolean {
  const fighter = layer.fighter(entityId, foe, false);
  fighter?.strike("attack", 1);
  return fighter !== undefined;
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
  it("skips bone-only branches in the draw list while the skeleton still follows the animation", () => {
    const actor = new RiggedBeastActor(makeRiggedGltf("balrog"), "balrog");
    actor.update(1 / actor.spec.idleRate, null);
    actor.root.updateMatrixWorld(true);
    const mesh = actor.root.getObjectByProperty("isSkinnedMesh", true);
    if (!(mesh instanceof SkinnedMesh)) throw new Error("Missing beast skin");
    mesh.skeleton.update();
    expect(mesh.skeleton.boneMatrices?.[13]).toBeCloseTo(0.05);
    const projected: string[] = [];
    actor.root.traverseVisible((node) => projected.push(node.type));
    expect(projected).toEqual(["Group", "SkinnedMesh"]);
    actor.dispose();
  });

  it("keeps a visible attachment on its animated bone", () => {
    const beast = makeRiggedGltf("balrog");
    const attachment = new Mesh();
    attachment.name = "crown";
    beast.scene.getObjectByName("mixamorigHips")!.add(attachment);
    const actor = new RiggedBeastActor(beast, "balrog");
    actor.update(1 / actor.spec.idleRate, null);
    actor.root.updateMatrixWorld(true);
    const heights: number[] = [];
    actor.root.traverseVisible((node) => {
      if (node.name === attachment.name) heights.push(node.matrixWorld.elements[13]);
    });
    expect(heights).toEqual([expect.closeTo(0.05)]);
    actor.dispose();
  });

  it("maps every catalogued beast to its rigged spec with positive scale and height", () => {
    const specs = Object.values(RIGGED_BEAST_SPECS);
    expect(specs.map((spec) => spec.species).sort()).toEqual([...FRONTIER_BEAST_SPECIES].sort());
    for (const spec of specs) {
      const row = beastOfModel(spec.species);
      expect(spec.path).toBe(FRONTIER_BEASTS[spec.species].path);
      expect(riggedBeastCatalogName(spec.species)).toBe(row.name);
      expect(riggedBeastRenderScale(spec.species, 1)).toBeGreaterThan(0);
      expect(riggedBeastHeight(spec.species, 1)).toBeGreaterThan(0.5);
    }
  });

  it("gives back every picture of a beast when the map closes, its glow as well as its colour", async () => {
    const gltf = makeRiggedGltf("balrog");
    const pictures = { map: new Texture(), emissiveMap: new Texture() };
    gltf.scene.traverse((node) => {
      if (node instanceof Mesh) Object.assign(node.material, pictures);
    });
    vi.spyOn(gltfLoader, "loadAsync").mockResolvedValue(gltf);
    const givenBack: string[] = [];
    for (const [name, picture] of Object.entries(pictures))
      picture.addEventListener("dispose", () => givenBack.push(name));
    const layer = new RiggedBeastLayer(new Scene(), { camera: new PerspectiveCamera() });
    await layer.ensureSpecies("balrog");
    expect(givenBack).toEqual([]);

    layer.dispose();
    expect(givenBack.toSorted()).toEqual(["emissiveMap", "map"]);
  });

  it("prepares the Surface and Hollow programs once each, even if the same Ettin needs both at once", async () => {
    const load = vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("ettin"));
    const prepared: number[] = [];
    const layer = new RiggedBeastLayer(new Scene(), {
      camera: new PerspectiveCamera(),
      compilePipelines: async (model) => {
        const mesh = model.children[0] as Mesh<BoxGeometry, MeshStandardNodeMaterial>;
        prepared.push(mesh.material.userData.beastLayer);
      },
    });
    await Promise.all([layer.ensureSpecies("ettin", 0), layer.ensureSpecies("ettin", 2)]);
    expect(layer.hasSpecies("ettin", 0)).toBe(true);
    expect(layer.hasSpecies("ettin", 2)).toBe(true);
    await layer.ensureSpecies("ettin", 1);
    await layer.ensureSpecies("ettin", 3);
    expect(prepared).toEqual([0, 2]);
    expect(load).toHaveBeenCalledOnce();
    layer.dispose();
  });

  it("prewarms only the attack effects, and compiles only the first encounter depth", async () => {
    const loadSpy = vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async (path: string) => {
      const match = Object.values(RIGGED_BEAST_SPECS).find((spec) => spec.path === path);
      if (!match) throw new Error(`Unexpected path ${path}`);
      return makeRiggedGltf(match.species);
    });
    const prepared: Mesh[] = [];
    const compilePipelines = vi.fn(async (model: Object3D) => {
      model.traverse((part) => {
        if (part instanceof Mesh) prepared.push(part);
      });
    });
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, {
      camera,
      compilePipelines,
    });

    const warmed = layer.prewarmEffects();
    expect(compilePipelines).toHaveBeenCalledOnce();
    expect(compilePipelines.mock.calls[0][0].parent).toBeNull();
    const opening = prepared.flatMap((mesh) => [mesh.material].flat().map((material) => material.name));
    expect(opening).toContain("rigged-ground-glow");
    expect(opening).toContain("rigged-fire-body");
    expect(opening).not.toContain("rigged-lightning");
    markWorldInteractive();
    await warmed;

    expect(loadSpy).not.toHaveBeenCalled();
    const flames = prepared.filter(
      (mesh) => !Array.isArray(mesh.material) && mesh.material.name === "rigged-fire-body",
    );
    expect(flames).toHaveLength(1);
    expect(prepared.some((mesh) => !Array.isArray(mesh.material) && mesh.material.name === "rigged-lightning")).toBe(
      true,
    );
    const attackParts = compilePipelines.mock.calls.length;
    await layer.prewarmEffects();
    expect(compilePipelines).toHaveBeenCalledTimes(attackParts);
    await layer.ensureSpecies("balrog");
    expect(loadSpy).toHaveBeenCalledTimes(1);
    expect(layer.hasSpecies("balrog", 0)).toBe(true);
    expect(layer.hasSpecies("golem", 0)).toBe(false);
    expect(compilePipelines).toHaveBeenCalledTimes(attackParts + 1);
    layer.dispose();
  });

  it("lights a beast on the map with a material of its own at every depth, and leaves one placed elsewhere as authored", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("golem"));
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, {
      camera,
      compilePipelines: async () => {},
    });

    await layer.ensureSpecies("golem");
    const depthMaterials = new Set<unknown>();
    const programs = new Set<string>();
    for (const depth of [0, 1, 2, 3] as const) {
      await layer.ensureSpecies("golem", depth);
      layer.mount(10, {
        species: "golem",
        position: new Vector3(0, 0, 0),
        rotationY: 0,
        scale: 1,
        layer: depth,
      });
      const mesh = layer.group.children[0].children.find((child) => child instanceof Mesh) as Mesh;
      expect(mesh.material).toBeInstanceOf(MeshStandardNodeMaterial);
      const material = mesh.material as MeshStandardNodeMaterial;
      expect(material.userData.beastLayer).toBe(depth);
      programs.add(material.customProgramCacheKey());
      depthMaterials.add(material);
    }
    expect(depthMaterials.size).toBe(4);
    expect(programs.size).toBe(2);

    const template = makeRiggedGltf("golem");
    const authored = (template.scene.children[0] as Mesh).material;
    const elsewhere = new RiggedBeastActor(template, "golem");
    elsewhere.setPlacement(new Vector3(), 0, 1);
    expect((elsewhere.root.children[0] as Mesh).material).toBe(authored);
    elsewhere.dispose();
    layer.dispose();
  });

  it.each([
    { backend: "webgpu", lit: 1, pools: 1 },
    { backend: "webgl2-fallback", lit: 0, pools: 2 },
  ] as const)(
    "lights two breaths at once on $backend with $lit real light and $pools drawn pools",
    async ({ backend, lit, pools }) => {
      settleGraphics({ look: BACKEND_LOOKS[backend], compilesShadersSynchronously: false, isPhone: false });
      vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("wyvern"));
      const scene = new Scene();
      const layer = new RiggedBeastLayer(scene, {
        camera: new PerspectiveCamera(),
        compilePipelines: async () => {},
      });
      await layer.ensureSpecies("wyvern");
      const shining = () => {
        const seen = { lit: 0, pools: 0 };
        scene.traverseVisible((node) => {
          if (node instanceof PointLight && node.intensity > 0) seen.lit += 1;
          if (node instanceof Mesh && node.material.name === "rigged-ground-light") seen.pools += 1;
        });
        return seen;
      };
      for (const [id, x] of [
        [1, 0],
        [2, 8],
      ] as const) {
        layer.mount(id, {
          species: "wyvern",
          position: new Vector3(x, 0, 0),
          rotationY: 0,
          scale: 1,
          layer: 0,
        });
        strikeAt(layer, id, new Vector3(x, 0, 4));
      }
      const play = (seconds: number) => {
        for (let frame = 0; frame < seconds * 60; frame += 1) layer.update(1 / 60);
      };
      expect(shining()).toEqual({ lit: 0, pools: 0 });
      play(1.4);
      expect(shining()).toEqual({ lit, pools });
      play(5);
      expect(shining()).toEqual({ lit: 0, pools: 0 });
      layer.dispose();
    },
  );

  it("drives concurrent Wyvern fire breaths on independent channels without stomping each other", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("wyvern"));
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, {
      camera,
      compilePipelines: async () => {},
    });

    await layer.ensureSpecies("wyvern");
    layer.mount(1, {
      species: "wyvern",
      position: new Vector3(-6, 0, 0),
      rotationY: 0,
      scale: 1,
      layer: 0,
    });
    layer.mount(2, {
      species: "wyvern",
      position: new Vector3(6, 0, 0),
      rotationY: 0,
      scale: 1,
      layer: 0,
    });

    expect(strikeAt(layer, 1, new Vector3(-6, 0, 4))).toBe(true);
    expect(strikeAt(layer, 2, new Vector3(6, 0, 4))).toBe(true);

    layer.mount(1, {
      species: "wyvern",
      position: new Vector3(-6, 0, 0),
      rotationY: 0,
      scale: 1,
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
      camera: new PerspectiveCamera(),
      compilePipelines: async () => {},
    });
    await layer.ensureSpecies("wyvern");
    const before = new Set<string>();
    scene.traverse((part) => before.add(part.uuid));
    layer.mount(1, {
      species: "wyvern",
      position: new Vector3(0, 0, 0),
      rotationY: 0,
      scale: 1,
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

  it("stands at its site's size at once, then grows to a larger one little by little", () => {
    const actor = new RiggedBeastActor(makeRiggedGltf("balrog"), "balrog");
    const sizeAfter = (seconds: number) => {
      actor.update(seconds, null);
      return actor.root.scale.x / riggedBeastRenderScale("balrog", 1);
    };
    actor.setPlacement(new Vector3(), 0, 1);
    expect(sizeAfter(0)).toBeCloseTo(1, 5);

    actor.setPlacement(new Vector3(), 0, 1.3);
    expect(sizeAfter(0)).toBeCloseTo(1, 5);
    expect(sizeAfter(0.5)).toBeCloseTo(1.1, 5);
    actor.setPlacement(new Vector3(), 0, 1.3);
    expect(sizeAfter(0.5)).toBeCloseTo(1.2, 5);
    expect(sizeAfter(5)).toBeCloseTo(1.3, 5);
    actor.dispose();
  });

  it("loops each beast's idle at its own pace and plays its other clips at full speed", () => {
    const idleTime = (species: FrontierSpecies) => {
      const gltf = makeRiggedGltf(species);
      const actor = new RiggedBeastActor(gltf, species, { castShadow: false });
      actor.update(0.4, null);
      const time = actor.mixer.clipAction(gltf.animations[0]).time;
      actor.dispose();
      return time;
    };
    for (const species of nonEmpty(FRONTIER_BEAST_SPECIES))
      expect(idleTime(species), species).toBeCloseTo(0.4 * RIGGED_BEAST_SPECS[species].idleRate, 5);
  });

  it("gives its fight every attack clip with the blow moment its spec names, and plays the strike, hit and fall the fight asks", async () => {
    const marked = (name: string, mark: number) =>
      new AnimationClip(name, 1.5, [new NumberKeyframeTrack("mixamorigHips.position[y]", [0, 1.5], [mark, mark])]);
    const clips = { idle: 0, attack: 1, attack_2: 2, attack_3: 3, hit: 4, death: 5 };
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => ({
      ...makeRiggedGltf("troll"),
      animations: Object.entries(clips).map(([name, mark]) => marked(name, mark)),
    }));
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, { camera, compilePipelines: async () => {} });
    await layer.ensureSpecies("troll");
    layer.mount(1, {
      species: "troll",
      position: new Vector3(0, 0, 0),
      rotationY: 0,
      scale: 1,
      layer: 0,
    });
    const playing = () => Math.round(layer.group.children[0].getObjectByName("mixamorigHips")!.position.y);
    const fighter = layer.fighter(1, new Vector3(0, 0, 4), false)!;
    expect(fighter.timing()).toMatchObject({ reach: "melee", walksUp: null });
    expect(fighter.timing().strikes.map(({ clip, blowAt }) => [clip, blowAt])).toEqual([
      ["attack", 0.97],
      ["attack_2", 1.5],
      ["attack_3", 2.73],
    ]);
    const after = (play: () => void) => {
      play();
      layer.update(0.5);
      const shown = playing();
      layer.update(3);
      return shown;
    };

    expect(after(() => fighter.flinch(1))).toBe(clips.hit);
    expect(["attack", "attack_2", "attack_3"].map((clip) => after(() => fighter.strike(clip, 1)))).toEqual([
      clips.attack,
      clips.attack_2,
      clips.attack_3,
    ]);
    expect(after(() => fighter.fall({ rate: 1, from: 0 }))).toBe(clips.death);
    layer.dispose();
  });

  it("keeps a beast its fight will fell standing, through its site's removal, until the fight's fall, then lets it fall", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("wyvern"));
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const layer = new RiggedBeastLayer(scene, {
      camera,
      compilePipelines: async () => {},
    });
    await layer.ensureSpecies("wyvern");
    const shadows = new ShadowRefreshPolicy();
    shadows.consumeRefresh(0, 0);
    layer.mount(42, {
      species: "wyvern",
      position: new Vector3(4, 0, 4),
      rotationY: 0,
      scale: 1,
      layer: 0,
    });
    expect(shadows.consumeRefresh(0, 0)).toBe(false);
    layer.group.traverse((node) => expect(node.castShadow).toBe(false));
    const fighter = layer.fighter(42, new Vector3(0, 0, 4), true)!;
    layer.unmount(42);
    expect(mountedIds(layer)).toEqual([]);
    layer.update(2.5);
    expect(layer.group.children).toHaveLength(1);
    fighter.fall({ rate: 1, from: 0 });
    layer.update(1.9);
    expect(layer.group.children).toHaveLength(1);
    expect(shadows.consumeRefresh(0, 0)).toBe(false);
    layer.update(0.2);
    const size = layer.group.children[0].scale.clone();
    expect(layer.group.children[0].position.y).toBe(0);
    layer.update(0.25);
    expect(layer.group.children[0].position.y).toBeLessThan(-0.2);
    expect(layer.group.children[0].scale).toEqual(size);
    expect(shadows.consumeRefresh(0, 0)).toBe(false);
    layer.update(0.3);
    expect(layer.group.children).toHaveLength(0);
    layer.dispose();
  });

  it("sinks a beast that already lies the moment its fight lets go of it", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("troll"));
    const layer = new RiggedBeastLayer(new Scene(), {
      camera: new PerspectiveCamera(),
      compilePipelines: async () => {},
    });
    await layer.ensureSpecies("troll");
    layer.mount(42, {
      species: "troll",
      position: new Vector3(4, 0, 4),
      rotationY: 0,
      scale: 1,
      layer: 0,
    });
    const [beast] = layer.group.children;
    const size = beast.scale.clone();
    layer.fighter(42, new Vector3(0, 0, 4), true)!.fall({ rate: 1, from: 0 });
    layer.update(2.5);
    expect(beast.position.y).toBe(0);
    layer.unmount(42);
    layer.update(0.25);
    expect(beast.scale).toEqual(size);
    expect([beast.position.x, beast.position.z]).toEqual([4, 4]);
    expect(beast.position.y).toBeLessThan(-0.2);
    layer.update(0.15);
    expect(beast.position.y).toBeCloseTo(-riggedBeastHeight("troll", 1), 5);
    layer.update(0.3);
    expect(layer.group.children).toHaveLength(0);
    layer.dispose();
  });

  it("holds a beast its fight will fell standing however long the fight waits, and lets it go when the fight is broken off", async () => {
    const marked = (name: string, mark: number) =>
      new AnimationClip(name, 1.5, [new NumberKeyframeTrack("mixamorigHips.position[y]", [0, 1.5], [mark, mark])]);
    const clips = { idle: 0, attack: 1, hit: 4, death: 5 };
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => ({
      ...makeRiggedGltf("troll"),
      animations: Object.entries(clips).map(([name, mark]) => marked(name, mark)),
    }));
    const layer = new RiggedBeastLayer(new Scene(), {
      camera: new PerspectiveCamera(),
      compilePipelines: async () => {},
    });
    await layer.ensureSpecies("troll");
    layer.mount(1, {
      species: "troll",
      position: new Vector3(0, 0, 0),
      rotationY: 0,
      scale: 1,
      layer: 0,
    });
    const playing = () => Math.round(layer.group.children[0].getObjectByName("mixamorigHips")!.position.y);
    const fighter = layer.fighter(1, new Vector3(0, 0, 4), true)!;
    layer.update(9);
    expect(playing()).toBe(clips.idle);
    fighter.fightOver!();
    layer.update(0.5);
    expect(playing()).toBe(clips.idle);
    layer.unmount(1);
    expect(layer.group.children).toHaveLength(0);
    layer.dispose();
  });

  it("ends a beast's coming fall when the map is hidden before its fight fells it", async () => {
    vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => makeRiggedGltf("wyvern"));
    const layer = new RiggedBeastLayer(new Scene(), {
      camera: new PerspectiveCamera(),
      compilePipelines: async () => {},
    });
    await layer.ensureSpecies("wyvern");
    layer.mount(42, {
      species: "wyvern",
      position: new Vector3(4, 0, 4),
      rotationY: 0,
      scale: 1,
      layer: 0,
    });
    layer.group.traverse((node) => expect(node.castShadow).toBe(false));
    const fighter = layer.fighter(42, new Vector3(0, 0, 4), true)!;
    layer.unmount(42);
    layer.setVisible(false);
    expect(layer.group.children).toHaveLength(0);
    fighter.fall({ rate: 1, from: 0 });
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
      camera,
      compilePipelines: async () => {},
    });

    await layer.ensureSpecies("wyvern");
    expect(
      layer.mount(42, {
        species: "wyvern",
        position: new Vector3(4, 0, 4),
        rotationY: 0,
        scale: 1,
        layer: 0,
      }),
    ).toBe(true);
    expect(mountedIds(layer)).toEqual([42]);
    expect(layer.group.children).toHaveLength(1);
    expect(layer.group.children[0].rotation.y).toBe(0);

    const attackerPos = new Vector3(10, 0, 4);
    expect(strikeAt(layer, 42, attackerPos)).toBe(true);
    expect(layer.group.children[0].rotation.y).toBeCloseTo(worldYawBetween(new Vector3(4, 0, 4), attackerPos), 3);

    const directions = [
      new Vector3(4, 0, 10),
      new Vector3(-2, 0, 4),
      new Vector3(4, 0, -2),
      new Vector3(4 + Math.sqrt(3), 0, 5),
    ];
    for (const target of directions) {
      expect(strikeAt(layer, 42, target)).toBe(true);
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
        scale: 1,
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
        scale: 1,
        layer: 0,
      }),
    ).toBe(true);
    expect(layer.group.children[0].rotation.y).toBeCloseTo(0, 3);

    strikeAt(layer, 42, attackerPos);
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

    layer.fighter(42, attackerPos, true)!.fall({ rate: 1, from: 0 });
    layer.unmount(42);
    expect(mountedIds(layer)).toEqual([]);
    expect(layer.group.children).toHaveLength(1);

    layer.update(3.5);
    expect(layer.group.children).toHaveLength(1);
    layer.update(0.5);
    expect(layer.group.children).toHaveLength(0);
    layer.dispose();
  });
});

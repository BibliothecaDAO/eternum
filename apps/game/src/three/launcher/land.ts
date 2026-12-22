import { beastOfModel, TroopTier } from "@bibliothecadao/types";
import {
  AmbientLight,
  DirectionalLight,
  Euler,
  type Group,
  HemisphereLight,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  type PerspectiveCamera,
  Scene,
  Texture,
  Vector3,
} from "three";

import { ClipTroopArmyLayer } from "@/three/characters/clip-troops/clip-troop-army-layer";
import { configureWorldSunShadows } from "@/three/effects/world-sun-shadows";
import type { Lens } from "@/three/map-finish";
import type { PipelineCompiler } from "@/three/pipeline-compiler";
import { prepareBuildingModel } from "@/three/scenes/hexception-models";
import { FRONTIER_BEASTS } from "@/three/structures/frontier-beast";
import { HyperstructureModel } from "@/three/structures/hyperstructure-model";
import { RiggedBeastEffects } from "@/three/structures/rigged-beast-effects";
import { RiggedBeastActor } from "@/three/structures/rigged-beasts";
import { SettlementModel } from "@/three/structures/settlement-model";
import { createSpireKit } from "@/three/structures/spire-kit";
import { SpireModel } from "@/three/structures/spire-model";
import { createStructureModel } from "@/three/structures/structure-model-factory";
import { ProceduralTerrain } from "@/three/terrain/procedural-terrain";
import { terrainHexToWorld } from "@/three/terrain/terrain-coordinates";
import { gltfLoader } from "@/three/utils/gltf-loader";

import type { CameraPose } from "./camera-pose";
import { landTerrain, type LandSet, type Piece } from "./land-set";
import { MoodSky, sunWay } from "./mood-sky";
import { MOODS } from "./moods";
import { raisePeaks } from "./peaks";

const SHADOW_HALF = { least: 6, most: 20 };
const SHADOW_MAP = 2048;
const TUFT_RELIEF = 0.007;

export interface LandHost {
  camera: PerspectiveCamera;
  compile: PipelineCompiler;
  phone: boolean;
}

export interface Land {
  scene: Scene;
  update(delta: number, pose: CameraPose): void;
  lens(pose: CameraPose): Lens;
  release(): void;
}

type StandingModel = {
  group: Group;
  setCount(count: number): void;
  setMatrixAt(index: number, matrix: Matrix4): void;
  updateAnimations(delta: number): void;
  dispose(): void;
};

export async function buildLand({ camera, compile, phone }: LandHost, set: LandSet): Promise<Land> {
  const mood = MOODS[set.mood];
  const scene = new Scene();
  const terrain = new ProceduralTerrain({
    look: { tuftRelief: TUFT_RELIEF, water: "water" in mood ? mood.water : null },
  });
  const lights = {
    sun: new DirectionalLight(),
    ambient: new AmbientLight(),
    hemisphere: new HemisphereLight(),
  };
  const sky = new MoodSky(scene, mood);
  const updates: ((delta: number) => void)[] = [];
  const releases: (() => void)[] = [];

  const release = () => {
    for (const giveBack of releases) giveBack();
    releaseMeshes(scene);
    terrain.dispose();
    lights.sun.shadow.dispose();
    scene.clear();
  };

  const surfaceAt = (x: number, z: number) => terrain.sampleHeight(x, z);
  const spotOf = ({
    hex: [col, row],
    nudge: [right, near] = [0, 0],
    lift = 0,
  }: Pick<Piece, "hex" | "nudge" | "lift">) => {
    const { x, z } = terrainHexToWorld(col, row);
    return new Vector3(x + right, surfaceAt(x + right, z + near) + 0.02 + lift, z + near);
  };
  const placeOf = ({ yaw = 0, scale = 1, ...at }: Omit<Piece, "path">) =>
    new Matrix4()
      .makeRotationY(yaw)
      .scale(new Vector3(scale, scale, scale))
      .setPosition(spotOf(at));

  const standModel = async (model: StandingModel, at: Omit<Piece, "path">) => {
    releases.push(() => model.dispose());
    model.setCount(1);
    model.setMatrixAt(0, placeOf(at));
    await compile(model.group, scene);
    scene.add(model.group);
    updates.push((delta) => model.updateAnimations(delta));
  };
  const standBuilding = async (source: Group, at: Piece) => {
    const model = prepareBuildingModel(source);
    model.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = part.receiveShadow = true;
    });
    model.applyMatrix4(placeOf(at));
    await compile(model, scene);
    scene.add(model);
  };
  const standPiece = async (piece: Piece) => {
    const gltf = await gltfLoader.loadAsync(piece.path);
    if (piece.building) return standBuilding(gltf.scene, piece);
    releases.push(() => releaseMeshes(gltf.scene));
    const model = createStructureModel(gltf, piece.path, 1, piece.path);
    if (model instanceof SettlementModel) {
      if (piece.order) model.setOrderAt(0, piece.order);
      await model.prepare();
    }
    await standModel(model, piece);
  };
  const standTower = ({ progress, ...at }: LandSet["towers"][number]) => {
    const model = new HyperstructureModel(1);
    model.setConstructionAt(0, { entityId: 17, progress, completed: progress === 100 });
    return standModel(model, at);
  };
  const standSpire = ({ layer, ...at }: LandSet["spires"][number]) =>
    standModel(new SpireModel(createSpireKit(layer), 1), at);

  const effects = new RiggedBeastEffects(scene, camera);
  releases.push(() => effects.dispose());
  const standBeast = async ({ species, yaw = 0, scale = 1, ...at }: LandSet["beasts"][number]) => {
    const template = await gltfLoader.loadAsync(FRONTIER_BEASTS[species].path);
    const actor = new RiggedBeastActor(template, species, { castShadow: true });
    actor.setPlacement(spotOf(at), yaw, beastOfModel(species).scale * scale);
    scene.add(actor.root);
    updates.push((delta) => actor.update(delta, effects, true));
    releases.push(() => {
      actor.dispose();
      releaseMeshes(template.scene);
    });
  };

  const troops = new ClipTroopArmyLayer(scene, compile);
  releases.push(() => troops.dispose());
  const standTroops = async () => {
    troops.setShadowsEnabled(true);
    await troops.prewarmTemplates(new Set(set.troops.map(({ category }) => category)));
    const standing = set.troops.map((troop) => ({
      entityId: troop.id,
      category: troop.category,
      tier: TroopTier.T1,
      motion: "idle" as const,
      groundSpeed: 0,
      position: spotOf(troop),
      rotation: new Euler(0, troop.yaw ?? 0, 0),
      color: troop.color,
    }));
    updates.push((delta) => {
      troops.sync(standing);
      troops.update(delta);
    });
  };

  try {
    terrain.setQuality("high");
    terrain.setGridAtRest(0);
    await terrain.loadProps();
    const page = await terrain.preparePageAsync(landTerrain(set));
    terrain.present([page], await terrain.prepareFogMaskAsync([page]));
    configureWorldSunShadows(lights.sun, true, SHADOW_MAP);
    scene.add(terrain.object3d, lights.sun, lights.sun.target, lights.ambient, lights.hemisphere);
    if ("peaks" in mood) scene.add(raisePeaks(mood.peaks, set.heart ?? [0, 0], set.open ?? (() => 1)));
    await Promise.all([
      standTroops(),
      ...set.pieces.map(standPiece),
      ...set.towers.map(standTower),
      ...set.spires.map(standSpire),
      ...set.beasts.map(standBeast),
      set.dress({
        add: (object) => void scene.add(object),
        each: (update) => void updates.push(update),
        heightAt: surfaceAt,
        toSun: sunWay(mood),
        phone,
      }),
    ]);
  } catch (error) {
    release();
    throw error;
  }

  return {
    scene,
    update(delta, { target, distance }) {
      for (const update of updates) update(delta);
      effects.update(delta);
      terrain.update(delta);
      lights.sun.target.position.set(...target);
      spreadShadow(lights.sun, distance);
      sky.dress(lights, delta);
    },
    lens: ({ distance }) => ({ focus: distance, depth: distance * 0.45, bokeh: 0, grade: mood.grade }),
    release,
  };
}

function spreadShadow({ shadow }: DirectionalLight, distance: number): void {
  const half = Math.min(SHADOW_HALF.most, Math.max(SHADOW_HALF.least, distance));
  if (shadow.camera.right === half) return;
  Object.assign(shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1 });
  shadow.camera.updateProjectionMatrix();
}

function releaseMeshes(root: Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.geometry.dispose();
    for (const material of [part.material].flat() as Material[]) {
      for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
      material.dispose();
    }
  });
}

import { beastOfModel, type BiomeType } from "@bibliothecadao/types";
import { Color, Euler, Group, Matrix4, type PerspectiveCamera, type Scene, Vector3 } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import {
  BIOMES_LAB_BEASTS,
  BIOMES_LAB_STRUCTURES,
  BIOMES_LAB_TROOPS,
  BIOMES_LAB_BANDS,
  BIOMES_LAB_LAYERS,
  biomesLabBiomeAt,
  biomesLabLight,
  biomesLabSlots,
  biomesLabTerrainRequest,
  judgeHeightPlane,
  type BiomesLabSettings,
  type BiomesLabSlot,
  type BiomesLabStructure,
  type HeightPlaneSample,
  type HeightPlaneVerdict,
} from "@/lab/biomes/biomes-lab-catalog";
import { ClipTroopArmyLayer, resolveClipTroopModel } from "../characters/clip-troops/clip-troop-army-layer";
import { reconcileClipTroopArmyRepresentations } from "../characters/clip-troops/clip-troop-army-representation";
import { ARMY_MODEL_SCALE, isShipModel } from "../constants/army-constants";
import { HEX_SIZE } from "../constants/scene-constants";
import { ArmyModel } from "../managers/army-model";
import type InstancedModel from "../managers/instanced-model";
import { landmarkModel, wellShrineSiteModel } from "../managers/map-site-manager";
import type { createPipelineCompiler } from "../pipeline-compiler";
import { RewardTileModel } from "../rewards/reward-tile-model";
import { FRONTIER_BEASTS, isRiggedBeastSpecies, type RiggedBeastSpecies } from "../structures/frontier-beast";
import { FrontierModel, type BeastLayer } from "../structures/frontier-model";
import { HyperstructureModel } from "../structures/hyperstructure-model";
import { RiggedBeastEffects } from "../structures/rigged-beast-effects";
import { RiggedBeastActor, disposeRiggedTemplate } from "../structures/rigged-beasts";
import { SettlementModel } from "../structures/settlement-model";
import { createSpireKit } from "../structures/spire-kit";
import { SpireModel } from "../structures/spire-model";
import { createStructureModel, type StructureModel } from "../structures/structure-model-factory";
import type { ProceduralTerrain } from "../terrain/procedural-terrain";
import { terrainHexToWorld } from "../terrain/terrain-coordinates";
import { gltfLoader } from "../utils/gltf-loader";
import { SIDE_HEX } from "@/tokens";
import { mountLabWorld } from "./lab-world";

const FOOTPRINT_RADIUS = HEX_SIZE * 0.5;
const MAP_CAMERA = { targetRow: 0, eyeRow: 0, height: 34, back: 30, lift: 0 };
const GROUND_CAMERA = {
  targetRow: BIOMES_LAB_BANDS.beasts.firstRow,
  eyeRow: BIOMES_LAB_BANDS.beasts.firstRow - 2,
  height: 1.2,
  back: 0,
  lift: 0.6,
};

interface Placed {
  label: string;
  position: Vector3;
}

export interface BiomesLabStats {
  drawCalls: number;
  triangles: number;
  subjects: number;
  heightPlane: HeightPlaneVerdict | null;
}

export interface BiomesLabHandle {
  update(settings: BiomesLabSettings): Promise<void>;
  stats(): BiomesLabStats;
  dispose(): void;
}

const ARMY_SLOTS = biomesLabSlots(BIOMES_LAB_TROOPS.length, BIOMES_LAB_BANDS.armies);
const BEAST_SLOTS = biomesLabSlots(BIOMES_LAB_BEASTS.length, BIOMES_LAB_BANDS.beasts);
const STRUCTURE_SLOTS = biomesLabSlots(BIOMES_LAB_STRUCTURES.length, BIOMES_LAB_BANDS.structures);

class BiomesLabArmies {
  private readonly model: ArmyModel;
  private readonly clipTroops: ClipTroopArmyLayer;
  private readonly placed = new Map<number, Placed & { troop: (typeof BIOMES_LAB_TROOPS)[number] }>();
  private readonly ready = new Set<number>();
  private readonly articulated = new Set<number>();

  constructor(
    scene: Scene,
    private readonly ground: ProceduralTerrain,
    biomeAt: (col: number, row: number) => BiomeType,
    compile: ReturnType<typeof createPipelineCompiler>,
  ) {
    this.model = new ArmyModel(scene, biomeAt, compile);
    this.model.setShadowsEnabled(true);
    this.clipTroops = new ClipTroopArmyLayer(scene, compile);
    this.clipTroops.setShadowsEnabled(true);
  }

  async show(biomeAt: (col: number, row: number) => BiomeType, isCurrent: () => boolean): Promise<Placed[]> {
    const types = BIOMES_LAB_TROOPS.map((troop, index) => {
      const { col, row } = ARMY_SLOTS[index];
      return this.model.getModelTypeForEntity(index + 1, troop.category, troop.tier, biomeAt(col, row));
    });
    await Promise.all([this.model.preloadModels(new Set(types)), this.clipTroops.prewarmTemplates()]);
    if (!isCurrent()) return [];
    BIOMES_LAB_TROOPS.forEach((troop, index) => {
      const entityId = index + 1;
      const position = slotPosition(ARMY_SLOTS[index], this.ground);
      const slot = this.model.allocateInstanceSlot(entityId);
      this.model.assignModelToEntity(entityId, types[index]);
      this.model.updateInstance(
        entityId,
        slot,
        position,
        new Vector3().setScalar(ARMY_MODEL_SCALE),
        new Euler(),
        new Color(SIDE_HEX.own),
      );
      this.placed.set(entityId, { label: `${troop.category} ${troop.tier}`, position, troop });
    });
    this.model.setVisibleSlots([...this.placed.keys()].flatMap((id) => this.model.getEntitySlot(id) ?? []));
    this.model.flushInstanceUploads();
    this.model.requestBoundsUpdate();
    this.model.applyPendingBounds();
    return [...this.placed.values()];
  }

  hide(): void {
    for (const entityId of this.placed.keys()) this.model.releaseEntity(entityId);
    this.placed.clear();
    this.articulated.clear();
    this.clipTroops.sync([]);
  }

  update(delta: number): void {
    this.clipTroops.sync(
      [...this.placed.entries()].flatMap(([entityId, { troop }]) => {
        const instance = this.model.getInstanceData(entityId);
        const modelType = this.model.getAssignedModelType(entityId);
        if (!instance || !resolveClipTroopModel(troop.category, troop.tier, isShipModel(modelType))) return [];
        return [
          {
            entityId,
            category: troop.category,
            motion: "idle" as const,
            groundSpeed: 0,
            position: instance.position,
            rotation: instance.rotation,
            color: SIDE_HEX.own,
          },
        ];
      }),
    );
    this.clipTroops.update(delta);
    this.ready.clear();
    for (const entityId of this.placed.keys()) if (this.clipTroops.hasActor(entityId)) this.ready.add(entityId);
    reconcileClipTroopArmyRepresentations({
      activeEntityIds: this.articulated,
      readyEntityIds: this.ready,
      setLegacyModelVisible: (entityId, visible) => this.model.setEntityRepresentationVisible(entityId, visible),
    });
    this.model.flushInstanceUploads();
  }

  dispose(): void {
    this.clipTroops.dispose();
    this.model.dispose();
  }
}

class BiomesLabModels {
  readonly group = new Group();
  private readonly models: Array<InstancedModel | RewardTileModel> = [];
  private readonly actors: Array<{ actor: RiggedBeastActor; template: GLTF }> = [];
  private readonly effects: RiggedBeastEffects;

  constructor(
    scene: Scene,
    camera: PerspectiveCamera,
    private readonly ground: ProceduralTerrain,
  ) {
    this.effects = new RiggedBeastEffects(scene, camera);
    scene.add(this.group);
  }

  async showBeasts(layer: BeastLayer, isCurrent: () => boolean): Promise<Placed[]> {
    return Promise.all(
      BIOMES_LAB_BEASTS.map(async (species, index) => {
        const position = slotPosition(BEAST_SLOTS[index], this.ground);
        const { name, scale } = beastOfModel(species);
        const gltf = await gltfLoader.loadAsync(FRONTIER_BEASTS[species].path);
        if (!isCurrent()) return { label: name, position };
        if (isRiggedBeastSpecies(species)) this.standRigged(gltf, species, position, scale, layer);
        else {
          const model = new FrontierModel(gltf, 1, species);
          model.setLayerAt(0, layer);
          this.stand(model, position, scale);
        }
        return { label: name, position };
      }),
    );
  }

  async showStructures(layer: BeastLayer, isCurrent: () => boolean): Promise<Placed[]> {
    return Promise.all(
      BIOMES_LAB_STRUCTURES.map(async (structure, index) => {
        const position = slotPosition(STRUCTURE_SLOTS[index], this.ground);
        const model = await buildStructure(structure);
        if (!isCurrent()) {
          model.dispose();
          return { label: structure.label, position };
        }
        if (model instanceof FrontierModel) model.setLayerAt(0, layer);
        this.stand(model, position, 1);
        return { label: structure.label, position };
      }),
    );
  }

  clear(): void {
    this.effects.clear();
    this.models.splice(0).forEach((model) => {
      model.group.removeFromParent();
      model.dispose();
    });
    this.actors.splice(0).forEach(({ actor, template }) => {
      actor.dispose();
      disposeRiggedTemplate(template.scene);
    });
  }

  update(delta: number): void {
    this.models.forEach((model) => model.updateAnimations(delta));
    this.actors.forEach(({ actor }) => actor.update(delta, this.effects, true));
    this.effects.update(delta);
  }

  dispose(): void {
    this.clear();
    this.effects.dispose();
    this.group.removeFromParent();
  }

  private stand(model: InstancedModel | RewardTileModel, position: Vector3, scale: number): void {
    model.setMatrixAt(0, new Matrix4().makeScale(scale, scale, scale).setPosition(position));
    model.setCount(1);
    this.group.add(model.group);
    this.models.push(model);
  }

  private standRigged(
    template: GLTF,
    species: RiggedBeastSpecies,
    position: Vector3,
    scale: number,
    layer: BeastLayer,
  ): void {
    const actor = new RiggedBeastActor(template, species, { castShadow: true });
    actor.setPlacement(position, 0, scale, layer);
    actor.playAction("idle");
    this.group.add(actor.root);
    this.actors.push({ actor, template });
  }
}

async function buildStructure(structure: BiomesLabStructure): Promise<StructureModel> {
  switch (structure.kind) {
    case "model": {
      const model = createStructureModel(await gltfLoader.loadAsync(structure.path), structure.path, 1, structure.name);
      if (model instanceof SettlementModel) {
        await model.prepare();
        if (model.kind === "realm") model.setOrderAt(0, 1);
        else model.setRelationshipAt(0, "owned");
        if (model.wonder) model.setWonderEntityAt(0, 1001);
      }
      return model;
    }
    case "hyperstructure": {
      const model = new HyperstructureModel(1);
      model.setConstructionAt(0, { entityId: 1, progress: 100, completed: true });
      return model;
    }
    case "site":
      return (await wellShrineSiteModel(structure.site)).model;
    case "deep":
      return (await landmarkModel(structure.site.key, structure.site.name, 1)).model;
    case "spire":
      return new SpireModel(createSpireKit(structure.layer), 1);
  }
}

function slotPosition(slot: BiomesLabSlot, ground: ProceduralTerrain): Vector3 {
  const { x, z } = terrainHexToWorld(slot.col, slot.row);
  return new Vector3(x, ground.sampleHeight(x, z), z);
}

function footprintHeights(position: Vector3, ground: ProceduralTerrain): number[] {
  return [
    ground.sampleHeight(position.x, position.z),
    ...Array.from({ length: 6 }, (_, corner) => {
      const angle = (corner * Math.PI) / 3;
      return ground.sampleHeight(
        position.x + Math.cos(angle) * FOOTPRINT_RADIUS,
        position.z + Math.sin(angle) * FOOTPRINT_RADIUS,
      );
    }),
  ];
}

function aimCamera(
  camera: PerspectiveCamera,
  controls: OrbitControls,
  settings: BiomesLabSettings,
  ground: ProceduralTerrain,
) {
  const pose = settings.camera === "ground" ? GROUND_CAMERA : MAP_CAMERA;
  const target = terrainHexToWorld(0, pose.targetRow);
  const eye = terrainHexToWorld(0, pose.eyeRow);
  const groundY = ground.sampleHeight(target.x, target.z);
  controls.target.set(target.x, groundY + pose.lift, target.z);
  camera.position.set(eye.x, groundY + pose.height, eye.z + pose.back);
  controls.update();
}

export async function mountBiomesLab(
  container: HTMLElement,
  initial: BiomesLabSettings,
  signal: AbortSignal,
): Promise<BiomesLabHandle> {
  const world = await mountLabWorld(container, "biomes-lab");
  const { scene, camera, controls, ground, compile } = world;
  let settings = initial;
  const armies = new BiomesLabArmies(
    scene,
    ground.terrain,
    (col, row) => biomesLabBiomeAt(settings.biome, col, row),
    compile,
  );
  const models = new BiomesLabModels(scene, camera, ground.terrain);
  let placed: Placed[] = [];
  let shown = "";
  let generation = 0;
  let disposed = false;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    generation++;
    armies.dispose();
    models.dispose();
    world.dispose();
  };

  const update = async (next: BiomesLabSettings) => {
    const token = ++generation;
    const isCurrent = () => token === generation && !disposed;
    const cameraMoved = next.camera !== settings.camera;
    settings = next;
    const regrounded = await ground.present(
      biomesLabTerrainRequest(next),
      BIOMES_LAB_LAYERS[next.layer].place,
      isCurrent,
    );
    if (!isCurrent()) return;
    if (regrounded || cameraMoved) aimCamera(camera, controls, next, ground.terrain);
    const subjects = `${next.layer}:${next.biome}:${next.mist}:${next.armies}:${next.beasts}:${next.structures}`;
    if (subjects !== shown) {
      armies.hide();
      models.clear();
      placed = [];
      shown = "";
      const layer = next.layer as BeastLayer;
      const groups = await Promise.all([
        next.armies ? armies.show((col, row) => biomesLabBiomeAt(next.biome, col, row), isCurrent) : [],
        next.beasts ? models.showBeasts(layer, isCurrent) : [],
        next.structures ? models.showStructures(layer, isCurrent) : [],
      ]);
      if (!isCurrent()) return;
      placed = groups.flat();
      shown = subjects;
    }
  };

  try {
    signal.throwIfAborted();
    controls.minDistance = 2;
    await update(initial);
    signal.throwIfAborted();
    world.run(
      (delta) => {
        armies.update(delta);
        models.update(delta);
      },
      () => biomesLabLight(settings),
    );

    return {
      update,
      stats: () => ({
        ...world.drawStats(),
        subjects: placed.length,
        heightPlane: settings.check
          ? judgeHeightPlane(
              placed.map(
                (subject): HeightPlaneSample => ({
                  label: subject.label,
                  baseY: subject.position.y,
                  groundYs: footprintHeights(subject.position, ground.terrain),
                }),
              ),
            )
          : null,
      }),
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

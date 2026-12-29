import { TERRAIN_BIOME_DESCRIPTORS } from "./terrain-palette";
import { SnowTracks } from "./snow-tracks";
import type { GroundContacts } from "./ground-contacts";
import { Group, Matrix4, Vector3, type Scene } from "three";
import type { PipelineCompiler } from "../pipeline-compiler";
import { clone as cloneWithSkeleton } from "three/addons/utils/SkeletonUtils.js";
import type UniformNode from "three/src/nodes/core/UniformNode.js";
import { interleavedGradientNoise, screenCoordinate, uniform } from "three/tsl";
import type { MeshStandardNodeMaterial, NodeMaterial } from "three/webgpu";
import { createCreatureAnimator, type Foot } from "./creatures/biome-creature-animator.js";
import {
  castsShadowAsItWalks,
  disposeBiomeCreature,
  loadBiomeCreature,
  releaseBiomeCreatureBones,
} from "./creatures/biome-creature-assets";
import { creatureTraits, type CreatureSpecies, type CreatureTraits } from "./creatures/biome-creature-catalog";
import {
  BiomeCreaturePopulation,
  MAX_CREATURES,
  herdOf,
  homeTile,
  type RoamingCreature,
  type WildlifeThreat,
  wildlifeRegion,
} from "./creatures/biome-creature-population";
import { findNearestTerrainHex, terrainCellKey, terrainNeighborCoordinates } from "./terrain-coordinates";
import { getTerrainPropRole } from "./terrain-prop-catalog";
import type { TerrainPropView } from "./terrain-prop-view";
import type { TerrainCellInput, TerrainPropInstance, TerrainSurfaceSample } from "./terrain-types";
import { isTerrainWaterBiome } from "./terrain-water";
import { releaseDrawnObject } from "../utils/release-drawn-object";
import { isDiscoveredCell } from "@/three/terrain/terrain-cell";

type Animator = ReturnType<typeof createCreatureAnimator>;
interface WildlifeView {
  root: Group;
  animator: Animator;
  rigScale: number;
  height: number;
  ground: (Point & { surface: TerrainSurfaceSample }) | null;
}
interface Point {
  x: number;
  z: number;
}

const FLIGHT_HEIGHT = 0.8;
const SIZE_VARIATION = 0.16;
const YOUNG_SIZE = 0.62;
const FADE_IN_MS = 1_500;

export class TerrainWildlife {
  readonly object3d = new Group();
  private readonly population = new BiomeCreaturePopulation((from, to, species) => this.isPathClear(from, to, species));
  private readonly templates = new Map<CreatureSpecies, Promise<Group | null>>();
  private readonly views = new Map<number, WildlifeView>();
  private readonly failures = new Set<string>();
  private readonly threats: WildlifeThreat[] = [];
  private cells = new Map<string, TerrainCellInput>();
  private obstacles = new Map<string, TerrainPropInstance[]>();
  private tracks?: SnowTracks;
  private readonly foot = new Vector3();
  private view: TerrainPropView | null = null;
  private time = 0;
  private readonly up = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly orientation = new Matrix4();
  private disposed = false;
  private pending = 0;
  private needsLoad = true;
  private needsPopulation = false;
  private lateArrival: { isAway: boolean; share: UniformNode<"float", number>; standSince?: number } | null = null;

  constructor(
    private readonly sampleSurface: (x: number, z: number) => TerrainSurfaceSample,
    private readonly reveal: (material: NodeMaterial) => void,
    private readonly compilePipelines?: PipelineCompiler,
    private readonly targetScene?: Scene,
  ) {
    this.object3d.name = "terrain-wildlife";
  }

  sync(cells: readonly TerrainCellInput[], props: readonly TerrainPropInstance[]): void {
    this.cells = new Map(cells.map((cell) => [terrainCellKey(cell.col, cell.row), cell]));
    this.tracks?.retain((x, z) => this.snowAt(x, z));
    this.obstacles.clear();
    for (const prop of props) {
      if (getTerrainPropRole(prop.archetype) === "groundcover") continue;
      const key = terrainCellKey(prop.ownerCol, prop.ownerRow);
      const list = this.obstacles.get(key) ?? [];
      list.push(prop);
      this.obstacles.set(key, list);
    }
    this.population.restrictTo(cells);
    for (const view of this.views.values()) view.ground = null;
    this.needsPopulation = true;
    this.removeReleasedViews();
    this.needsLoad = true;
  }

  setArmies(armies: readonly { worldX: number; worldZ: number; isMoving: boolean }[]): void {
    this.threats.length = armies.length;
    armies.forEach((army, index) => {
      const threat = (this.threats[index] ??= { x: 0, z: 0, moving: false });
      threat.x = army.worldX;
      threat.z = army.worldZ;
      threat.moving = army.isMoving;
    });
    this.population.setThreats(this.threats);
  }

  keepAway(): void {
    this.lateArrival = { isAway: true, share: uniform(0, "float") };
  }

  letIn(): void {
    if (this.lateArrival) this.lateArrival.isAway = false;
  }

  async load(): Promise<void> {
    if (this.disposed || !this.object3d.visible || this.lateArrival?.isAway) return;
    this.populatePresentedTerrain();
    this.needsLoad = false;
    await Promise.all(
      [...new Set([...this.population.creatures.values()].map((creature) => creature.species))].map((species) =>
        this.loadTemplate(species),
      ),
    );
    if (!this.disposed) await this.attachMissingViews();
  }

  update(deltaSeconds: number, seenFrom: TerrainPropView | null = null, contacts?: GroundContacts): void {
    if (this.disposed || !this.object3d.visible || this.lateArrival?.isAway) return;
    const dt = Number.isFinite(deltaSeconds) ? Math.min(0.05, Math.max(0, deltaSeconds)) : 0;
    this.view = seenFrom;
    this.time += dt;
    this.population.update(dt);
    this.removeReleasedViews();
    // Loading is triggered once per population change, never one promise per animation frame.
    if (this.needsLoad) void this.load();
    this.fadeInOnceAllStand();
    for (const creature of this.population.creatures.values()) {
      const view = this.views.get(creature.id);
      if (!view || !this.bringIntoPicture(view, creature, seenFrom)) continue;
      this.poseView(view, creature);
      const { movement, size, sidles } = creatureTraits(creature.species);
      if (contacts && movement !== "water") {
        const fade = (this.lateArrival?.share.value ?? 1) * (1 - creature.lift);
        contacts.walker(
          view.root,
          size * (sidles ? 1.2 : 0.65),
          size * 1.1,
          view.height,
          castsShadowAsItWalks(creature.species),
          fade,
          view.ground!.surface,
        );
      }
    }
    this.tracks?.advance(deltaSeconds, seenFrom);
  }

  private snowAt(x: number, z: number) {
    const hex = findNearestTerrainHex(x, z);
    const cell = this.cells.get(terrainCellKey(hex.col, hex.row));
    return isDiscoveredCell(cell) && !cell.occupied && TERRAIN_BIOME_DESCRIPTORS[cell.biome].snow > 0;
  }

  private footfall(root: Group, scale: number, size: number, foot: Foot, x: number, z: number) {
    if (
      !root.parent ||
      !this.view ||
      !SnowTracks.near(this.view, root.position.x, root.position.y, root.position.z) ||
      (this.lateArrival && this.lateArrival.share.value < 1)
    )
      return;
    const point = this.foot
      .set(x * scale, 0, z * scale)
      .applyQuaternion(root.quaternion)
      .add(root.position);
    if (!this.snowAt(point.x, point.z)) return;
    const ground = this.sampleSurface(point.x, point.z);
    if (ground.biome === null || isTerrainWaterBiome(ground.biome)) return;
    if (!this.tracks) {
      this.tracks = new SnowTracks();
      this.reveal(this.tracks.mesh.material);
      this.object3d.add(this.tracks.mesh);
    }
    this.tracks.land(foot, root, point.x, point.z, size, ground);
  }

  getStats() {
    return {
      count: this.population.creatures.size,
      cap: MAX_CREATURES,
      loaded: this.views.size,
      pending: this.pending,
      failed: [...this.failures],
      visible: this.object3d.visible,
      fadedIn: this.lateArrival?.share.value ?? 1,
      creatures: [...this.population.creatures.values()].map((creature) => ({
        id: creature.id,
        species: creature.species,
        x: creature.x,
        z: creature.z,
        herd: herdOf(creature),
        region: wildlifeRegion(homeTile(this.population.creatures.get(herdOf(creature))!)),
        biome: this.sampleSurface(creature.x, creature.z).biome,
        moving: creature.speed > 0,
        activity: describeActivity(creature),
        mood: creature.mood,
      })),
    };
  }

  dispose(): void {
    this.disposed = true;
    this.tracks?.dispose();
    this.object3d.clear();
    for (const { root } of this.views.values()) {
      releaseDrawnObject(root);
      releaseBiomeCreatureBones(root);
    }
    this.views.clear();
    this.population.creatures.clear();
    this.cells.clear();
    this.obstacles.clear();
    this.templates.forEach((promise) => {
      void promise.then((template) => {
        if (template) disposeBiomeCreature(template);
      });
    });
    this.templates.clear();
  }

  private populatePresentedTerrain(): void {
    if (!this.needsPopulation) return;
    this.population.sync([...this.cells.values()]);
    this.needsPopulation = false;
    this.removeReleasedViews();
  }

  private fadeInOnceAllStand(): void {
    if (!this.lateArrival || [...this.population.creatures.values()].some((one) => this.isOnItsWay(one))) return;
    const now = performance.now();
    this.lateArrival.standSince ??= now;
    this.lateArrival.share.value = Math.min(1, (now - this.lateArrival.standSince) / FADE_IN_MS);
  }

  private isOnItsWay({ id, species }: RoamingCreature): boolean {
    return !this.views.has(id) && !this.failures.has(species);
  }

  private finish(material: MeshStandardNodeMaterial, { tone }: CreatureTraits): void {
    this.reveal(material);
    if (tone) material.color.setRGB(...tone);
    if (this.lateArrival)
      material.maskNode = this.lateArrival.share.greaterThan(interleavedGradientNoise(screenCoordinate));
  }

  private loadTemplate(species: CreatureSpecies): Promise<Group | null> {
    let promise = this.templates.get(species);
    if (!promise) {
      this.pending++;
      promise = loadBiomeCreature(species, (material) => this.finish(material, creatureTraits(species)))
        .catch((error) => {
          this.failures.add(species);
          console.error(`[terrain-wildlife] Could not load ${species}`, error);
          return null;
        })
        .finally(() => {
          this.pending--;
        });
      this.templates.set(species, promise);
    }
    return promise;
  }

  private async attachMissingViews(): Promise<void> {
    for (const creature of this.population.creatures.values()) {
      const template = await this.loadTemplate(creature.species);
      if (this.disposed) return;
      if (!template || this.views.has(creature.id) || !this.population.creatures.has(creature.id)) continue;
      const rig = cloneWithSkeleton(template) as Group;
      const root = new Group();
      root.name = `biome-creature:${creature.species}:${creature.id}`;
      root.add(rig);
      const grown = 1 + SIZE_VARIATION * (((creature.id * 0.618034) % 1) - 0.5);
      root.scale.setScalar(creature.young ? YOUNG_SIZE : grown);
      const rigScale = rig.scale.x * root.scale.x;
      const printSize = creatureTraits(creature.species).size * root.scale.x * 0.16;
      const view = {
        root,
        height: rig.userData.standingHeight,
        animator: createCreatureAnimator(rig, {
          seed: creature.id,
          footfall: (foot, x, z) => this.footfall(root, rigScale, printSize, foot, x, z),
        }),
        rigScale,
        ground: null,
      };
      this.poseView(view, creature);
      if (this.compilePipelines && this.targetScene) {
        try {
          await this.compilePipelines(root, this.targetScene);
        } catch (error) {
          console.error(`[terrain-wildlife] Could not precompile ${creature.species}`, error);
        }
        if (this.disposed || this.views.has(creature.id) || !this.population.creatures.has(creature.id)) {
          releaseDrawnObject(root);
          releaseBiomeCreatureBones(root);
          continue;
        }
      }
      this.views.set(creature.id, view);
      this.object3d.add(root);
    }
  }

  private removeReleasedViews(): void {
    for (const [id, view] of this.views)
      if (!this.population.creatures.has(id)) {
        this.object3d.remove(view.root);
        // The creature is a clone sharing its template's geometry and materials: those stay, its render objects go.
        releaseDrawnObject(view.root);
        releaseBiomeCreatureBones(view.root);
        this.views.delete(id);
      }
  }

  private bringIntoPicture(
    { root }: WildlifeView,
    { species, x, z }: RoamingCreature,
    seenFrom: TerrainPropView | null,
  ): boolean {
    const { size, movement } = creatureTraits(species);
    const seen = !seenFrom || seenFrom.shows(x, root.position.y, z, size, movement !== "water");
    if (seen && !root.parent) this.object3d.add(root);
    if (!seen) root.removeFromParent();
    return seen;
  }

  private groundUnder(view: WildlifeView, creature: RoamingCreature): TerrainSurfaceSample {
    if (view.ground?.x !== creature.x || view.ground.z !== creature.z)
      view.ground = { x: creature.x, z: creature.z, surface: this.sampleSurface(creature.x, creature.z) };
    return view.ground.surface;
  }

  private poseView(view: WildlifeView, creature: RoamingCreature): void {
    const traits = creatureTraits(creature.species);
    const surface = this.groundUnder(view, creature);
    const height = surface.height + FLIGHT_HEIGHT * creature.lift * creature.lift * (3 - 2 * creature.lift);
    view.root.position.set(creature.x, height, creature.z);
    const facing = traits.sidles ? creature.yaw - Math.PI / 2 : creature.yaw;
    this.up.set(...(traits.movement === "land" ? surface.normal : ([0, 1, 0] as const)));
    this.forward.set(Math.sin(facing), 0, Math.cos(facing)).projectOnPlane(this.up).normalize();
    this.right.crossVectors(this.up, this.forward).normalize();
    view.root.quaternion.setFromRotationMatrix(this.orientation.makeBasis(this.right, this.up, this.forward));
    view.animator.update(this.time, {
      distance: creature.stride / view.rigScale,
      pace: creature.speed / traits.pace,
      turn: creature.turn,
      action: creature.action,
      lift: creature.lift,
      stealth: creature.hunt?.phase === "stalk",
      gaze:
        creature.gaze === null ? null : Math.atan2(Math.sin(creature.gaze - facing), Math.cos(creature.gaze - facing)),
    });
  }

  private isPathClear(from: Point, to: Point, species: CreatureSpecies): boolean {
    const mode = creatureTraits(species).movement;
    let previousHeight: number | undefined;
    const samples = from.x === to.x && from.z === to.z ? 0 : 12;
    for (let index = Math.min(1, samples); index <= samples; index++) {
      const x = from.x + ((to.x - from.x) * index) / (samples || 1);
      const z = from.z + ((to.z - from.z) * index) / (samples || 1);
      const owner = findNearestTerrainHex(x, z);
      const cell = this.cells.get(terrainCellKey(owner.col, owner.row));
      if (!isDiscoveredCell(cell) || cell.occupied) return false;
      const surface = this.sampleSurface(x, z);
      if (mode === "air") continue;
      if (surface.biome === null || isTerrainWaterBiome(surface.biome) !== (mode === "water")) return false;
      if (
        mode === "land" &&
        (surface.normal[1] < 0.85 || (previousHeight !== undefined && Math.abs(surface.height - previousHeight) > 0.08))
      )
        return false;
      previousHeight = surface.height;
      if (!this.hasPropClearance(x, z, owner)) return false;
    }
    return true;
  }
  private hasPropClearance(x: number, z: number, owner: { col: number; row: number }): boolean {
    for (const cell of [owner, ...terrainNeighborCoordinates(owner.col, owner.row)]) {
      for (const prop of this.obstacles.get(terrainCellKey(cell.col, cell.row)) ?? []) {
        if (Math.hypot(x - prop.worldX, z - prop.worldZ) < 0.4 + prop.scale * 0.25) return false;
      }
    }
    return true;
  }
}

function describeActivity(creature: RoamingCreature): string {
  if (creature.caughtBy !== null) return "caught";
  if (creature.hunt) return creature.hunt.phase;
  if (creature.target) return creature.haste > 1 ? "run" : "walk";
  return creature.action;
}

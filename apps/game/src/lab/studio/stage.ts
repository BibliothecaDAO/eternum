import { REALM_SKIN_FAMILIES, type BattleEventSystemUpdate } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  FRAGMENT_MINE_KIND,
  getMinePresentation,
  RIFT_MINE_KIND,
  RealmLevels,
  TroopTier,
  TroopType,
  aspects,
  beastOfModel,
  catalogOrder,
  type AspectId,
  type ID,
} from "@bibliothecadao/types";
import { Box3, Group, Matrix4, Mesh, Vector3, type PerspectiveCamera, type Scene } from "three";

import { CombatPresentationCoordinator } from "@/three/combat/combat-presentation-coordinator";
import type { Lens } from "@/three/map-finish";
import { RiggedBeastEffects } from "@/three/structures/rigged-beast-effects";
import type { PipelineCompiler } from "@/three/pipeline-compiler";
import {
  WorldmapCombatPresentation,
  type WorldmapCombatPresentationDeps,
} from "@/three/scenes/worldmap-combat-presentation";
import { fightOutcome, type BattleSideCount } from "@/three/combat/fight-choreography";
import { riggedBeastFighter } from "@/three/combat/fighters";
import { FRONTIER_BEASTS, type FrontierSpecies } from "@/three/structures/frontier-beast";
import { RiggedBeastActor, disposeRiggedTemplate } from "@/three/structures/rigged-beasts";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { HYPERSTRUCTURE_MODEL_PATH } from "@/three/structures/hyperstructure-design";
import { HyperstructureModel } from "@/three/structures/hyperstructure-model";
import { disposeSceneTemplates } from "@/three/utils/scene-templates";
import { prepareBuildingModel } from "@/three/scenes/hexception-models";
import { OrderStandard } from "@/three/structures/order-standard";
import { resolveStructureRotationY } from "@/three/structures/structure-orientation";
import { REALM_ASSETS, realmModelIndex } from "@/three/structures/realm-design";
import { SettlementModel } from "@/three/structures/settlement-model";
import { terrainHexToWorld } from "@/three/terrain/terrain-coordinates";
import type { ProceduralTerrain } from "@/three/terrain/procedural-terrain";
import { worldYawBetween } from "@/three/utils/unit-facing";
import { gltfLoader } from "@/three/utils/utils";

import { ASPECT_HEX } from "@/tokens";

import { installLabGameRules } from "../lab-game-rules";
import { StudioArmies, type StudioTroop } from "./armies";
import {
  cameraPosition,
  pathDuration,
  poseAt,
  type StudioTracked,
  poseFromCamera,
  plannedPoses,
  type StudioPath,
  type StudioPose,
} from "./camera-path";
import { EndgameFixtureScene } from "../endgame-mist/fixture-scene";
import {
  STUDIO_BUILDING_PATHS,
  STUDIO_CENTRE_SHIFT,
  STUDIO_PLACES,
  STUDIO_REALM_KITS,
  clearedAtStep,
  createStudioEndgameFixture,
  createStudioMistRequest,
  createStudioTerrainRequest,
  isInStudioMist,
  type StudioPlace,
  type StudioRealmKit,
} from "./fixture";
import { isWhollyUnderEndgameMist } from "@/three/effects/endgame/field";

type Hex = { col: number; row: number };
type PreparedLand = {
  page: Awaited<ReturnType<ProceduralTerrain["preparePageAsync"]>>;
  mask: Awaited<ReturnType<ProceduralTerrain["prepareFogMaskAsync"]>>;
};

/** The moments the studio plays on a call, each through the game's own presentation of it. */
export const STUDIO_TRIGGERS = [
  "rise",
  "attack",
  "realm",
  "found",
  "march",
  "muster",
  "advance",
  "explore",
  "mist",
  "strike",
] as const;
export type StudioTrigger = (typeof STUDIO_TRIGGERS)[number];

const STUDIO_SUBJECTS = [
  "realm",
  "guard",
  "hyperstructure",
  "battle",
  "castles",
  "column",
  "banner",
  "buildings",
  "king",
  "rivals",
  "explorer",
  "veil",
] as const;
export type StudioSubject = (typeof STUDIO_SUBJECTS)[number];
const FREE_SET = STUDIO_SUBJECTS.filter((subject) => subject !== "explorer" && subject !== "veil");

const CENTRE_PAIR = Math.floor(STUDIO_PLACES.battleLine.length / 2);
const FIRST_GUARD = 1 + STUDIO_PLACES.battleLine.length * 2;
const FIRST_MARCHER = FIRST_GUARD + STUDIO_PLACES.guards.length;
const FIRST_MUSTER = FIRST_MARCHER + STUDIO_PLACES.routes.length;
const KING = FIRST_MUSTER + STUDIO_PLACES.musters.length;
const FIRST_RIVAL = KING + 1;
const EXPLORER = FIRST_RIVAL + STUDIO_PLACES.rivals.flat().length;
const EXPLORE_REST_SECONDS = 0.6;
const FIRST_CAUGHT = EXPLORER + 1;
const STUDIO_ORDER = 5;
const BANNER_SCALE = 2.5;
const HYPERSTRUCTURE_DESIGN = 17;
const LENS_DEPTH_SHARE = 0.4;
const SIGHT_CLEARANCE = 2.6;
const GUARD_SIGHT_CLEARANCE = 1.2;
const GUARD_SIGHT_REACH = 2;
const GUARD_TROOPS = [TroopType.Knight, TroopType.Archer, TroopType.Paladin] as const;
const FOOT_TROOPS = [TroopType.Knight, TroopType.Archer] as const;
const KNIGHT = { category: TroopType.Knight, tier: TroopTier.T1 };
const BATTLE_BEASTS = [
  [1, "wyvern"],
  [3, "cyclops"],
] as const satisfies readonly (readonly [number, FrontierSpecies])[];
const REALM_FALL_SECONDS = 0.3;
const REALM_RISE_SECONDS = 0.9;
const REALM_DUST_SCALE = 1.5;
const REALM_DUST_PUFFS = 6;
const REALM_DUST_REACH = 0.9;

export interface StudioBattleResult {
  attacker: BattleSideCount;
  defender: BattleSideCount;
}

const STUDIO_STRIKE: StudioBattleResult = {
  attacker: { before: 100, after: 100 },
  defender: { before: 100, after: 60 },
};

export const STUDIO_DEFEAT: StudioBattleResult = {
  attacker: { before: 100, after: 90 },
  defender: { before: 100, after: 0 },
};

const isSideCount = (side: unknown): side is BattleSideCount =>
  typeof side === "object" &&
  side !== null &&
  typeof (side as BattleSideCount).before === "number" &&
  typeof (side as BattleSideCount).after === "number";

const battleResultOf = (result: unknown): StudioBattleResult => {
  if (result === undefined) return STUDIO_STRIKE;
  const { attacker, defender } = result as Partial<StudioBattleResult>;
  if (!isSideCount(attacker) || !isSideCount(defender))
    throw new Error("A studio fight needs both sides' troop counts");
  return { attacker, defender };
};

export interface StudioContext {
  scene: Scene;
  terrain: ProceduralTerrain;
  camera: PerspectiveCamera;
  controls: { target: Vector3; enabled: boolean };
  compile: PipelineCompiler;
}

export class StudioStage {
  private context: StudioContext | null = null;
  private readonly realms: SettlementModel[] = [];
  private readonly realmHeights: number[] = [];
  private readonly castles: SettlementModel[] = [];
  private readonly buildings: Group[] = [];
  private readonly finds: { hex: Hex; model: Group }[] = [];
  private exploring: { step: number; resting: number } | null = null;
  private land: PreparedLand["page"] | null = null;
  private lands: { clear: PreparedLand; misty: PreparedLand[] } | null = null;
  private landShown: PreparedLand | null = null;
  private veil: EndgameFixtureScene | null = null;
  private veilLoad: Promise<void> | null = null;
  private standard: OrderStandard | null = null;
  private hyperstructure: HyperstructureModel | null = null;
  private dust: RiggedBeastEffects | null = null;
  private growth: { to: number; elapsed: number; shown: boolean; wait: number } | null = null;
  private armies: StudioArmies | null = null;
  private combat: CombatPresentationCoordinator | null = null;
  private combatBridge: WorldmapCombatPresentation | null = null;
  private troops: Record<"attacker" | "defender", StudioTroop> = {
    attacker: { category: TroopType.Knight, tier: TroopTier.T1 },
    defender: { category: TroopType.Archer, tier: TroopTier.T1 },
  };
  private cast = new Set<StudioSubject>(FREE_SET);
  private guardsInSight = new Set<(typeof STUDIO_PLACES.guards)[number]>();
  private realmLevel = 0;
  private hyperstructureProgress = 0;
  private readonly fallenPairs = new Set<number>();
  private readonly caughtFallen = new Set<number>();
  private readonly beasts: {
    pair: number;
    species: FrontierSpecies;
    template: GLTF;
    hex: Hex;
    actor: RiggedBeastActor | null;
  }[] = [];
  private take: {
    path: StudioPath;
    start: StudioPose;
    elapsed: number;
    fired: number;
    resolve: (live: boolean) => void;
  } | null = null;
  private disposed = false;
  private bokeh = 0;

  private readonly realmPaths: readonly string[];

  constructor(
    private readonly onCue: (trigger: string, args: Record<string, unknown>) => void,
    realmKit: StudioRealmKit = "base",
  ) {
    this.realmPaths = STUDIO_REALM_KITS[realmKit];
  }

  async prepare(context: StudioContext): Promise<void> {
    this.context = context;
    const { scene, terrain, compile } = context;
    // The armies place themselves by the game's map centre, read from its rules.
    installLabGameRules(new NativeFactStore(), STUDIO_CENTRE_SHIFT);
    this.land = await terrain.preparePageAsync(createStudioTerrainRequest());
    const [clear, ...misty] = await Promise.all(
      [null, ...STUDIO_PLACES.exploration.map((_, step) => step)].map((step) => this.prepareMist(step)),
    );
    this.lands = { clear: clear!, misty };
    this.showLand(clear!);
    for (const path of this.realmPaths) {
      const realm = await this.standRealmModel(path, STUDIO_PLACES.realm, null);
      this.realms.push(realm);
      this.realmHeights.push(new Box3().setFromObject(realm.group).getSize(new Vector3()).y);
    }
    for (const [index, { id }] of aspects.entries()) {
      const skin = realmModelIndex(RealmLevels.Empire, false, id, REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN);
      this.castles.push(await this.standRealmModel(REALM_ASSETS[skin]!.path, STUDIO_PLACES.castles[index]!, id));
    }
    for (const [index, path] of STUDIO_BUILDING_PATHS.entries()) {
      this.buildings.push(await this.standBuilding(path, STUDIO_PLACES.buildings[index]!));
    }
    for (const [hex, kind] of [
      [STUDIO_PLACES.rift, RIFT_MINE_KIND],
      [STUDIO_PLACES.fragmentMine, FRAGMENT_MINE_KIND],
    ] as const) {
      this.finds.push({ hex, model: await this.standFind(getMinePresentation(kind).model, hex) });
    }
    this.standard = await this.raiseStandard();
    this.hyperstructure = new HyperstructureModel(1);
    await compile(this.hyperstructure.group, scene);
    scene.add(this.hyperstructure.group);
    this.armies = new StudioArmies(scene, terrain, compile);
    await this.armies.prepare();
    this.combat = new CombatPresentationCoordinator(scene);
    await this.loadBeasts();
    this.combatBridge = new WorldmapCombatPresentation(this.combatDeps(this.armies.roster()));
    this.reset();
    await this.armies.whenReady();
  }

  reset(cast: readonly StudioSubject[] = FREE_SET, realmLevel = 0): void {
    this.stop();
    this.cast = new Set(cast);
    this.growth = null;
    this.sweepDust();
    this.setRealmLevel(realmLevel);
    this.resetHyperstructure();
    for (const castle of this.castles) castle.group.visible = this.cast.has("castles");
    for (const building of this.buildings) building.visible = this.cast.has("buildings");
    this.exploring = null;
    this.context?.terrain.cancelShroudReveals();
    if (this.lands) this.showLand(this.cast.has("explorer") ? this.lands.misty[0]! : this.lands.clear);
    for (const { model } of this.finds) model.visible = false;
    this.veil?.reset();
    this.veil?.setShown(this.cast.has("veil"));
    if (this.standard) this.standard.group.visible = this.cast.has("banner");
    this.context?.terrain.refreshPropOccupancy(() => false);
    this.fallenPairs.clear();
    this.caughtFallen.clear();
    this.standBeasts();
    this.armies?.clearFallen();
    this.guardsInSight = new Set();
    this.placeArmies();
  }

  trigger(name: Exclude<StudioTrigger, "strike">, args: Record<string, unknown> = {}): void {
    if (name === "rise") this.rise(Number(args.progress ?? 100));
    else if (name === "attack") this.attack(Number(args.pair ?? CENTRE_PAIR), battleResultOf(args.result));
    else if (name === "march") this.march();
    else if (name === "muster") this.muster();
    else if (name === "advance") this.advance();
    else if (name === "explore") this.explore();
    else if (name === "mist") this.veil?.play();
    else if (name === "found") this.foundRealm(Number(args.after ?? 0));
    else this.growRealm(Number(args.level ?? this.realmLevel + 1));
  }

  setTroops(troops: Partial<Record<"attacker" | "defender", StudioTroop>>): void {
    this.troops = { ...this.troops, ...troops };
    this.placeArmies();
  }

  /** Where each subject stands, for paths framed around it. */
  places(): Record<StudioPlace, [number, number, number]> {
    const names = [
      "realm",
      "hyperstructure",
      "king",
      "faceOff",
      "explorerFrom",
      "explorerTo",
      "attacker",
      "defender",
      "firstCastle",
      "lastCastle",
      "firstBuilding",
      "lastBuilding",
      "columnFrom",
      "columnTo",
      "banner",
      "spire",
    ] as const;
    return Object.fromEntries(names.map((name) => [name, this.placeAt(name).toArray()])) as Record<
      StudioPlace,
      [number, number, number]
    >;
  }

  pose(): StudioPose {
    const { camera, controls } = this.requireContext();
    return { ...poseFromCamera(camera.position.toArray(), controls.target.toArray(), camera.fov), bokeh: this.bokeh };
  }

  lens(): Lens {
    const distance = this.requireContext().camera.position.distanceTo(this.requireContext().controls.target);
    return { focus: distance, depth: distance * LENS_DEPTH_SHARE, bokeh: this.bokeh };
  }

  setPose(pose: StudioPose): void {
    const { camera, controls } = this.requireContext();
    this.bokeh = pose.bokeh ?? 0;
    applyPose(camera, controls, pose);
  }

  isCastReady(): boolean {
    return !this.cast.has("veil") || this.veil !== null;
  }

  castReady(): Promise<void> {
    if (this.isCastReady()) return Promise.resolve();
    this.veilLoad ??= this.prepareVeil();
    return this.veilLoad;
  }

  /**
   * Plays a path from the current pose. Settles when it ends, is stopped or replaced: true while the stage is still up,
   * false when the stage was taken down under it (the page left, or another world mounted).
   */
  play(path: StudioPath): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    this.stop();
    const { controls } = this.requireContext();
    controls.enabled = false;
    this.clearSightLines(path);
    return new Promise((resolve) => {
      this.take = { path, start: this.pose(), elapsed: 0, fired: 0, resolve };
      this.advanceTake(0);
    });
  }

  /** Ends a playing path where it stands and gives the camera back to the mouse. */
  stop(): void {
    const take = this.take;
    if (!take) return;
    this.take = null;
    this.requireContext().controls.enabled = true;
    take.resolve(!this.disposed);
  }

  status() {
    return {
      playing: this.take !== null,
      takeSeconds: this.take?.elapsed ?? 0,
      realmLevel: this.realmLevel,
      hyperstructureProgress: this.hyperstructureProgress,
      troops: this.troops,
      cast: [...this.cast],
    };
  }

  /**
   * One clock for the take and the world: a path's cues and the moments they start keep their order at any world
   * speed, and a slowed world films as slow motion, camera and all.
   */
  update(delta: number): void {
    this.advanceTake(delta);
    this.advanceGrowth(delta);
    this.dust?.update(delta);
    this.armies?.update(delta);
    for (const { actor } of this.beasts) actor?.update(delta, this.dust, true);
    this.advanceExploration(delta);
    if (this.context && this.veil) this.veil.update(delta, this.context.terrain, this.context.camera);
    this.fellTheCaught();
    this.combat?.update(delta);
    this.combatBridge?.update(delta);
    this.hyperstructure?.updateAnimations(delta);
    for (const realm of [...this.realms, ...this.castles]) if (realm.group.visible) realm.updateAnimations(delta);
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.dust?.dispose();
    this.standard?.dispose();
    this.combat?.dispose();
    this.armies?.dispose();
    for (const beast of this.beasts) {
      beast.actor?.root.removeFromParent();
      beast.actor?.dispose();
      disposeRiggedTemplate(beast.template.scene);
    }
    this.veil?.dispose();
    for (const model of [...this.realms, ...this.castles, this.hyperstructure]) {
      model?.group.removeFromParent();
      model?.dispose();
    }
    for (const model of [...this.buildings, ...this.finds.map((find) => find.model)]) {
      model.removeFromParent();
      disposeSceneTemplates([model]);
    }
    this.context = null;
  }

  private rise(progress: number): void {
    this.hyperstructureProgress = Math.max(0, Math.min(100, progress));
    if (this.hyperstructureProgress === 0) {
      this.resetHyperstructure();
      return;
    }
    this.hyperstructure?.setConstructionAt(0, {
      entityId: HYPERSTRUCTURE_DESIGN,
      progress: this.hyperstructureProgress,
      completed: this.hyperstructureProgress === 100,
    });
  }

  /** A fresh foundation: the model forgets the tower it showed, so the next rise animates from the ground. */
  private resetHyperstructure(): void {
    const model = this.hyperstructure;
    if (!model) return;
    this.hyperstructureProgress = 0;
    model.setCount(0);
    model.setCount(1);
    model.group.visible = this.cast.has("hyperstructure");
    model.setMatrixAt(0, this.placementMatrix("hyperstructure", facingTheMapCamera(HYPERSTRUCTURE_MODEL_PATH)));
    model.setConstructionAt(0, { entityId: HYPERSTRUCTURE_DESIGN, progress: 0, completed: false });
  }

  /** The attacker strikes the defender as a confirmed battle replays on the world map. */
  private attack(pair: number, result: StudioBattleResult): void {
    if (this.fallenPairs.has(pair)) return;
    const { attackerFalls, defenderFalls } = fightOutcome(result.attacker, result.defender);
    if (attackerFalls || defenderFalls) this.fallenPairs.add(pair);
    const attackerId = attackerOf(pair);
    const defenderId = defenderOf(pair);
    const battle: BattleEventSystemUpdate = {
      entityId: attackerId,
      battleData: {
        attackerId,
        defenderId,
        attackerOwner: 1,
        defenderOwner: 2,
        ambush: false,
        ...result,
        maxReward: [],
        timestamp: 0,
      },
    };
    this.combatBridge?.replayIndexed(battle);
  }

  private march(): void {
    STUDIO_PLACES.routes.forEach((route, index) => this.armies?.march(FIRST_MARCHER + index, route));
  }

  private async prepareMist(step: number | null): Promise<PreparedLand> {
    const { terrain } = this.requireContext();
    const page = await terrain.preparePageAsync(createStudioMistRequest(step));
    return { page, mask: await terrain.prepareFogMaskAsync([this.land!, page]) };
  }

  private showLand(mist: PreparedLand): void {
    if (!this.context || !this.land || this.landShown === mist) return;
    this.landShown = mist;
    this.context.terrain.present([this.land, mist.page], mist.mask);
  }

  private fellTheCaught(): void {
    if (!this.cast.has("veil")) return;
    STUDIO_PLACES.caught.forEach((hex, index) => {
      const entityId = FIRST_CAUGHT + index;
      if (this.caughtFallen.has(entityId) || !isWhollyUnderEndgameMist(this.hexPosition(hex), hex)) return;
      this.caughtFallen.add(entityId);
      this.armies?.fall(entityId);
    });
  }

  private explore(): void {
    if (!this.cast.has("explorer")) return;
    this.exploring = { step: 0, resting: 0 };
    this.exploreNextHex();
  }

  private advanceExploration(delta: number): void {
    const exploring = this.exploring;
    if (!exploring || this.armies?.isMoving(EXPLORER)) return;
    exploring.resting += delta;
    if (exploring.resting >= EXPLORE_REST_SECONDS) this.exploreNextHex();
  }

  private exploreNextHex(): void {
    const exploring = this.exploring;
    const route = STUDIO_PLACES.exploration;
    if (!exploring) return;
    const step = exploring.step + 1;
    if (step >= route.length) {
      this.exploring = null;
      return;
    }
    this.exploring = { step, resting: 0 };
    this.armies?.march(EXPLORER, [route[step - 1]!, route[step]!]);
    this.liftMist(step);
  }

  private liftMist(step: number): void {
    const terrain = this.context?.terrain;
    const land = this.lands?.misty[step];
    if (!terrain || !land) return;
    const before = clearedAtStep(step - 1);
    const source = STUDIO_PLACES.exploration[step - 1]!;
    for (const key of clearedAtStep(step)) {
      const [col, row] = key.split(":").map(Number) as [number, number];
      if (before.has(key) || !isInStudioMist({ col, row })) continue;
      terrain.queueShroudReveal(col, row, source);
      const find = this.finds.find((candidate) => candidate.hex.col === col && candidate.hex.row === row);
      if (find) terrain.whenShroudRevealed(col, row, () => (find.model.visible = this.cast.has("explorer")));
    }
    this.showLand(land);
  }

  private advance(): void {
    STUDIO_PLACES.rivals.flat().forEach((route, index) => this.armies?.march(FIRST_RIVAL + index, route));
  }

  private muster(): void {
    STUDIO_PLACES.musters.forEach((route, index) => this.armies?.march(FIRST_MUSTER + index, route));
  }

  private clearSightLines(path: StudioPath): void {
    const lines = plannedPoses(path, this.pose()).map((pose) => ({ eye: cameraPosition(pose), target: pose.target }));
    const inSight = ({ col, row }: { col: number; row: number }, clearance: number, reach: number) => {
      const { x, z } = terrainHexToWorld(col, row);
      return lines.some(({ eye, target }) => distanceToSegment(x, z, eye, pastTarget(eye, target, reach)) < clearance);
    };
    this.context?.terrain.refreshPropOccupancy((col, row) => inSight({ col, row }, SIGHT_CLEARANCE, 1));
    this.guardsInSight = new Set(
      STUDIO_PLACES.guards.filter((hex) => inSight(hex, GUARD_SIGHT_CLEARANCE, GUARD_SIGHT_REACH)),
    );
    this.placeArmies();
  }

  private growRealm(level: number): void {
    const to = Math.max(0, Math.min(this.realms.length - 1, level));
    if (to === this.realmLevel && !this.growth) return;
    this.growth = { to, elapsed: 0, shown: false, wait: 0 };
  }

  private foundRealm(after: number): void {
    this.setRealmLevel(0);
    this.standRealm(0);
    if (this.realms[0]) this.realms[0].group.visible = false;
    this.growth = { to: 0, elapsed: REALM_FALL_SECONDS, shown: false, wait: after };
  }

  private advanceGrowth(delta: number): void {
    const growth = this.growth;
    if (!growth) return;
    if (growth.wait > 0) {
      growth.wait -= delta;
      return;
    }
    if (growth.elapsed === 0) this.raiseDust();
    growth.elapsed += delta;
    const risen = growth.elapsed - REALM_FALL_SECONDS;
    if (risen >= 0 && !growth.shown) {
      growth.shown = true;
      this.setRealmLevel(growth.to);
      this.raiseDust();
    }
    const standing =
      risen < 0
        ? 1 - (growth.elapsed / REALM_FALL_SECONDS) ** 3
        : 1 - (1 - Math.min(1, risen / REALM_RISE_SECONDS)) ** 3;
    this.standRealm(standing);
    if (risen >= REALM_RISE_SECONDS) this.growth = null;
  }

  private sweepDust(): void {
    if (!this.context?.scene) return;
    this.dust?.dispose();
    this.dust = new RiggedBeastEffects(this.context.scene, this.context.camera);
  }

  private raiseDust(): void {
    const at = this.placeAt("realm");
    for (let puff = 0; puff < REALM_DUST_PUFFS; puff += 1) {
      const angle = (puff / REALM_DUST_PUFFS) * Math.PI * 2;
      const reach = new Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(REALM_DUST_REACH);
      this.dust?.dust(reach.add(at), REALM_DUST_SCALE);
    }
  }

  private standRealm(standing: number): void {
    const realm = this.realms[this.realmLevel];
    if (!realm) return;
    const sunk = new Matrix4().makeTranslation(0, -(1 - standing) * this.realmHeights[this.realmLevel]!, 0);
    realm.setMatrixAt(
      0,
      this.placementMatrix("realm", facingTheMapCamera(this.realmPaths[this.realmLevel]!)).premultiply(sunk),
    );
  }

  private setRealmLevel(level: number): void {
    this.realmLevel = Math.max(0, Math.min(this.realms.length - 1, level));
    this.standRealm(1);
    this.realms.forEach((realm, index) => (realm.group.visible = this.cast.has("realm") && index === this.realmLevel));
  }

  private placeArmies(): void {
    const armies = this.armies;
    if (!armies) return;
    STUDIO_PLACES.battleLine.forEach(({ attacker, defender }, pair) => {
      this.placeFighter(attackerOf(pair), this.troops.attacker, attacker, defender, "#e1b955");
      this.placeFighter(defenderOf(pair), this.troops.defender, defender, attacker, "#a33b39");
    });
    STUDIO_PLACES.guards.forEach((hex, index) => {
      const entityId = FIRST_GUARD + index;
      if (!this.cast.has("guard") || this.guardsInSight.has(hex)) return armies.withdraw(entityId);
      const category = GUARD_TROOPS[index % GUARD_TROOPS.length];
      armies.place({
        entityId,
        category,
        tier: TroopTier.T1,
        hex,
        yaw: facing(STUDIO_PLACES.realm, hex),
        color: "#e1b955",
      });
    });
    STUDIO_PLACES.routes.forEach(([from, next], index) => {
      const entityId = FIRST_MARCHER + index;
      if (!this.cast.has("column")) return armies.withdraw(entityId);
      const category = FOOT_TROOPS[index % FOOT_TROOPS.length];
      armies.place({ entityId, category, tier: TroopTier.T1, hex: from!, yaw: facing(from!, next!), color: "#e1b955" });
    });
    STUDIO_PLACES.musters.forEach(([from, next], index) => {
      const entityId = FIRST_MUSTER + index;
      if (!this.cast.has("banner")) return armies.withdraw(entityId);
      const category = GUARD_TROOPS[index % GUARD_TROOPS.length];
      const color = catalogOrder(STUDIO_ORDER).color;
      armies.place({ entityId, category, tier: TroopTier.T1, hex: from!, yaw: facing(from!, next!), color });
    });
    aspects.forEach(({ id }, side) =>
      STUDIO_PLACES.rivals[side]!.forEach(([from], rank) => {
        const entityId = FIRST_RIVAL + side * 3 + rank;
        if (!this.cast.has("rivals")) return armies.withdraw(entityId);
        const yaw = facing(from!, STUDIO_PLACES.faceOff);
        const category = GUARD_TROOPS[(rank + 1) % GUARD_TROOPS.length];
        armies.place({ entityId, category, tier: TroopTier.T1, hex: from!, yaw, color: ASPECT_HEX[id] });
      }),
    );
    if (!this.cast.has("explorer")) armies.withdraw(EXPLORER);
    else {
      const [from, next] = STUDIO_PLACES.exploration;
      armies.place({ entityId: EXPLORER, ...KNIGHT, hex: from!, yaw: facing(from!, next!), color: "#e1b955" });
    }
    STUDIO_PLACES.caught.forEach((hex, index) => {
      const entityId = FIRST_CAUGHT + index;
      if (!this.cast.has("veil")) return armies.withdraw(entityId);
      const category = GUARD_TROOPS[index % GUARD_TROOPS.length];
      armies.place({
        entityId,
        category,
        tier: TroopTier.T1,
        hex,
        yaw: facing(hex, STUDIO_PLACES.realm),
        color: "#a33b39",
      });
    });
    if (!this.cast.has("king")) armies.withdraw(KING);
    else {
      const { king, realm } = STUDIO_PLACES;
      armies.place({ entityId: KING, ...KNIGHT, hex: king, yaw: facing(king, realm), color: "#e1b955" });
    }
  }

  private placeFighter(entityId: number, troop: StudioTroop, hex: Hex, foe: Hex, color: string): void {
    if (!this.cast.has("battle") || this.beastAt(entityId)) this.armies?.withdraw(entityId);
    else this.armies?.place({ entityId, ...troop, hex, yaw: facing(hex, foe), color });
  }

  private combatDeps(armyManager: WorldmapCombatPresentationDeps["armyManager"]): WorldmapCombatPresentationDeps {
    return {
      armyManager,
      getCombatPresentation: () => this.combat ?? undefined,
      getArmyDisplayPosition: (entityId) => this.armyHex(entityId),
      getStructureHexPosition: (entityId) => this.beastAt(Number(entityId))?.hex,
      structureFighter: (entityId, foe) => {
        const beast = this.beastAt(Number(entityId));
        return beast?.actor ? riggedBeastFighter(beast.actor, beast.actor.reachByLook, foe) : undefined;
      },
    };
  }

  private beastAt(entityId: number) {
    return this.beasts.find((beast) => defenderOf(beast.pair) === entityId);
  }

  private async loadBeasts(): Promise<void> {
    for (const [pair, species] of BATTLE_BEASTS) {
      const template = await gltfLoader.loadAsync(FRONTIER_BEASTS[species].path);
      this.beasts.push({ pair, species, template, hex: STUDIO_PLACES.battleLine[pair]!.defender, actor: null });
    }
  }

  private standBeasts(): void {
    const { scene } = this.context ?? {};
    for (const beast of this.beasts) {
      beast.actor?.root.removeFromParent();
      beast.actor?.dispose();
      beast.actor = null;
      if (!scene || !this.cast.has("battle")) continue;
      const actor = new RiggedBeastActor(beast.template, beast.species, { castShadow: true });
      const { attacker } = STUDIO_PLACES.battleLine[beast.pair]!;
      actor.setPlacement(this.hexPosition(beast.hex), facing(beast.hex, attacker), beastOfModel(beast.species).scale);
      scene.add(actor.root);
      beast.actor = actor;
    }
  }

  private advanceTake(delta: number): void {
    const take = this.take;
    if (!take) return;
    take.elapsed += delta;
    const cues = (take.path.cues ?? []).toSorted((a, b) => a.at - b.at);
    while (take.fired < cues.length && cues[take.fired].at <= take.elapsed) {
      const cue = cues[take.fired++];
      this.onCue(cue.trigger, cue.args ?? {});
    }
    this.setPose(poseAt(take.path, take.elapsed, take.start, this.trackedAt(take.path.follow?.army)));
    if (take.elapsed >= pathDuration(take.path)) this.stop();
  }

  private trackedAt(army: StudioTracked | undefined): [number, number, number] | undefined {
    const armies = this.armies;
    if (!army || !armies) return undefined;
    const ids = army === "explorer" ? [EXPLORER] : STUDIO_PLACES.routes.map((_, index) => FIRST_MARCHER + index);
    const standing = ids.flatMap((id) => armies.positionOf(id) ?? []);
    if (standing.length === 0) return undefined;
    return standing
      .reduce((sum, at) => sum.add(at), new Vector3())
      .divideScalar(standing.length)
      .toArray();
  }

  private armyHex(entityId: ID) {
    const pair = STUDIO_PLACES.battleLine[Math.floor((Number(entityId) - 1) / 2)];
    return Number(entityId) % 2 === 1 ? pair?.attacker : pair?.defender;
  }

  private async standRealmModel(path: string, hex: Hex, aspect: AspectId | null): Promise<SettlementModel> {
    const { scene, compile } = this.requireContext();
    const realm = new SettlementModel(await gltfLoader.loadAsync(path), 1, "realm");
    realm.setCount(1);
    realm.setMatrixAt(0, this.hexMatrix(hex, facingTheMapCamera(path)));
    realm.setOrderAt(0, aspect ? undefined : STUDIO_ORDER, aspect);
    await realm.prepare();
    await compile(realm.group, scene);
    scene.add(realm.group);
    return realm;
  }

  private async standBuilding(path: string, hex: Hex): Promise<Group> {
    const { scene, compile } = this.requireContext();
    const building = prepareBuildingModel((await gltfLoader.loadAsync(path)).scene as Group);
    building.traverse((child) => {
      if (child instanceof Mesh) child.castShadow = child.receiveShadow = true;
    });
    building.applyMatrix4(this.hexMatrix(hex, 0));
    await compile(building, scene);
    scene.add(building);
    return building;
  }

  private async standFind(path: string, hex: Hex): Promise<Group> {
    const { scene, compile } = this.requireContext();
    const find = (await gltfLoader.loadAsync(path)).scene as Group;
    find.traverse((child) => {
      if (child instanceof Mesh) child.castShadow = child.receiveShadow = true;
    });
    find.applyMatrix4(this.hexMatrix(hex, facingTheMapCamera(path)));
    await compile(find, scene);
    scene.add(find);
    return find;
  }

  private async prepareVeil(): Promise<void> {
    const { scene, terrain, camera, compile } = this.requireContext();
    const veil = new EndgameFixtureScene(createStudioEndgameFixture(), STUDIO_CENTRE_SHIFT);
    try {
      await veil.prepare(scene, terrain, camera, compile);
    } catch (error) {
      veil.dispose();
      this.veilLoad = null;
      throw error;
    }
    if (this.disposed) {
      veil.dispose();
      return;
    }
    this.veil = veil;
    veil.setShown(this.cast.has("veil"));
  }

  private async raiseStandard(): Promise<OrderStandard> {
    const { scene, compile } = this.requireContext();
    const standard = OrderStandard.standalone(1);
    standard.setCount(1);
    standard.setMatrixAt(0, this.hexMatrix(STUDIO_PLACES.banner, 0).scale(new Vector3().setScalar(BANNER_SCALE)));
    standard.setOrderAt(0, STUDIO_ORDER);
    standard.needsUpdate();
    await standard.prepare();
    await compile(standard.group, scene);
    scene.add(standard.group);
    return standard;
  }

  private placementMatrix(place: StudioPlace, yaw: number): Matrix4 {
    return this.hexMatrix(STUDIO_PLACES[place], yaw);
  }

  private hexMatrix(hex: Hex, yaw: number): Matrix4 {
    const position = this.hexPosition(hex);
    return new Matrix4().makeRotationY(yaw).setPosition(position.x, position.y + 0.025, position.z);
  }

  private placeAt(place: StudioPlace): Vector3 {
    return this.hexPosition(STUDIO_PLACES[place]);
  }

  private hexPosition(hex: { col: number; row: number }): Vector3 {
    const { x, z } = terrainHexToWorld(hex.col, hex.row);
    return new Vector3(x, this.groundHeight(x, z), z);
  }

  private groundHeight(x: number, z: number): number {
    return this.context?.terrain.sampleHeight(x, z) ?? 0;
  }

  private requireContext(): StudioContext {
    if (!this.context) throw new Error("The studio stage is not prepared");
    return this.context;
  }
}

/**
 * A structure's yaw as the map turns it (`resolveStructureRotationY`): a realm always faces the map's camera; any other
 * structure takes one of the map's six turns, here the one that faces the camera too. The camera faces a structure
 * from the south (`turn` 0), where every take films its action from.
 */
function facingTheMapCamera(modelPath: string): number {
  return resolveStructureRotationY([modelPath], 0);
}

/** The yaw that turns a model on hex `from` to face hex `to`. */
function pastTarget(
  eye: [number, number, number],
  target: [number, number, number],
  reach: number,
): [number, number, number] {
  return [0, 1, 2].map((axis) => eye[axis] + (target[axis] - eye[axis]) * reach) as [number, number, number];
}

function distanceToSegment(
  x: number,
  z: number,
  [ax, , az]: [number, number, number],
  [bx, , bz]: [number, number, number],
): number {
  const length = (bx - ax) ** 2 + (bz - az) ** 2;
  const along = length === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / length));
  return Math.hypot(x - ax - along * (bx - ax), z - az - along * (bz - az));
}

const attackerOf = (pair: number) => 1 + pair * 2;
const defenderOf = (pair: number) => 2 + pair * 2;

function facing(from: Hex, to: Hex): number {
  const a = terrainHexToWorld(from.col, from.row);
  const b = terrainHexToWorld(to.col, to.row);
  return worldYawBetween(a, b);
}

/** Puts the camera at a pose and points the controls at its target. */
export function applyPose(camera: PerspectiveCamera, controls: { target: Vector3 }, pose: StudioPose): void {
  if (camera.fov !== pose.fov) {
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
  }
  camera.position.set(...cameraPosition(pose));
  controls.target.set(...pose.target);
  camera.lookAt(controls.target);
}

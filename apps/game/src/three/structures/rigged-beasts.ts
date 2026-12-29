import type { GroundContacts } from "../terrain/ground-contacts";
import { PetFreeing } from "./pet-freeing";
import type { VillagePet } from "../terrain/village-lanes";
import { beastOfModel, type StructureType, TroopType, type ID } from "@bibliothecadao/types";
import {
  AnimationMixer,
  Group,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
  SkinnedMesh,
  Sphere,
  Vector3,
  type AnimationAction,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { releaseDrawnObject } from "@/three/utils/release-drawn-object";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import type { PipelineCompiler } from "@/three/pipeline-compiler";
import type { AnimationVisibilityContext } from "@/three/types/animation";
import { type Fighter, type FighterTiming, type Reach } from "@/three/combat/fight-choreography";
import { riggedBeastFighter, troopReach } from "@/three/combat/fighters";
import { FightMotion } from "@/three/combat/fight-motion";
import { TURN_SECONDS, type goToFoe, type OwnPace, type WalkUp } from "@/three/combat/walk-up";
import { markShadowCastersChanged } from "@/three/shadow-refresh-policy";
import { GOES_OUT_SECONDS } from "@/three/terrain/ground-lights";
import { fallLandsTime, strikeHitTime } from "@/three/utils/clip-moments";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { warnIfModelLoadStalls } from "@/three/utils/model-load-watch";
import { disposeSceneTemplates } from "@/three/utils/scene-templates";
import { qualityModelPath } from "@/three/utils/quality-model";
import { worldYawBetween } from "@/three/utils/unit-facing";
import { CLIP_TROOP_MODELS } from "../characters/clip-troops/clip-troop-models";
import { clipVariantsOf, pickClipVariant } from "../characters/clip-variants";
import { FRONTIER_BEASTS, frontierSiteComposition, type FrontierSpecies, type SiteBeast } from "./frontier-beast";
import { beastProgram, createRiggedBeastLayerMaterial, type BeastLayer } from "./beast-layer-material";
import { RiggedBeastEffects, type SpellSchool } from "./rigged-beast-effects";
import { sunkShare } from "./sites-going-down";

const BEAST_MOTION_ACTIONS = ["idle", "attack", "hit", "death"] as const;
export type BeastMotionAction = (typeof BEAST_MOTION_ACTIONS)[number];
export const isBeastMotionAction = (name: string): name is BeastMotionAction =>
  BEAST_MOTION_ACTIONS.some((action) => action === name);

export type RiggedAttackEffect =
  | { readonly kind: "blow"; readonly at: number }
  | {
      readonly kind: "breath";
      readonly bone: string;
      readonly mouth: readonly [number, number, number];
      readonly from: number;
      readonly to: number;
    }
  | {
      readonly kind: "spell";
      readonly school: SpellSchool;
      readonly bone: string;
      readonly chargeFrom: number;
      readonly releaseAt: number;
      readonly endAt: number;
    }
  | { readonly kind: "weapon"; readonly reach: Reach; readonly at?: number };

export interface RiggedBeastSpec {
  readonly species: FrontierSpecies;
  readonly path: string;
  readonly fitScale: number;
  readonly aloft?: { readonly up: number; readonly ahead: number };
  readonly idleHeight: number;
  readonly idleRate: number;
  readonly walksUp?: OwnPace;
  readonly attack: RiggedAttackEffect;
  readonly attackVariants?: Readonly<Record<string, RiggedAttackEffect>>;
  readonly aura?: { readonly school: SpellSchool; readonly bone: string };
  readonly hiddenParts?: readonly string[];
}

const stragglerSpec = <Model extends FrontierSpecies>(
  species: Model,
  troop: TroopType,
  idleHeight: number,
): RiggedBeastSpec & { readonly species: Model } => {
  const { worldScale, walksUp, strikeLandsAt = {} } = CLIP_TROOP_MODELS[troop];
  const strike = (at?: number) => ({ kind: "weapon", reach: troopReach(troop), at }) as const;
  return {
    species,
    path: FRONTIER_BEASTS[species].path,
    fitScale: worldScale,
    idleHeight,
    idleRate: 1,
    walksUp,
    attack: strike(strikeLandsAt.attack),
    attackVariants: Object.fromEntries(Object.entries(strikeLandsAt).map(([clip, at]) => [clip, strike(at)])),
    hiddenParts: ["helmet", "shield_logo"],
  };
};

export const RIGGED_BEAST_SPECS = {
  troll: {
    species: "troll",
    path: FRONTIER_BEASTS.troll.path,
    fitScale: 1.54,
    idleHeight: 0.57,
    idleRate: 1,
    attack: { kind: "blow", at: 0.97 },
    attackVariants: {
      attack_2: { kind: "blow", at: 1.5 },
      attack_3: { kind: "blow", at: 2.73 },
    },
  },
  cyclops: {
    species: "cyclops",
    path: FRONTIER_BEASTS.cyclops.path,
    fitScale: 1.43,
    idleHeight: 0.577,
    idleRate: 0.75,
    attack: { kind: "blow", at: 1.33 },
  },
  colossus: {
    species: "colossus",
    path: FRONTIER_BEASTS.colossus.path,
    fitScale: 1.46,
    idleHeight: 0.66,
    idleRate: 1,
    attack: { kind: "blow", at: 1.33 },
  },
  wyvern: {
    species: "wyvern",
    path: FRONTIER_BEASTS.wyvern.path,
    fitScale: 1.35,
    aloft: { up: 0.25, ahead: 0.2 },
    idleHeight: 0.924,
    idleRate: 1,
    attack: { kind: "breath", bone: "mixamorigHead", mouth: [10.7, 5.3, -5.9], from: 0.85, to: 1.85 },
  },
  "dark-fey": {
    species: "dark-fey",
    path: FRONTIER_BEASTS["dark-fey"].path,
    fitScale: 0.9,
    aloft: { up: 0.15, ahead: 0 },
    idleHeight: 1.337,
    idleRate: 1,
    attack: {
      kind: "spell",
      school: "fey",
      bone: "mixamorigRightHandMiddle1",
      chargeFrom: 0.45,
      releaseAt: 1.0,
      endAt: 1.55,
    },
    aura: { school: "fey", bone: "mixamorigSpine2" },
  },
  wraith: {
    species: "wraith",
    path: FRONTIER_BEASTS.wraith.path,
    fitScale: 1.25,
    idleHeight: 1.031,
    idleRate: 1,
    attack: {
      kind: "spell",
      school: "shade",
      bone: "mixamorigRightHandMiddle1",
      chargeFrom: 0.5,
      releaseAt: 1.05,
      endAt: 1.6,
    },
    aura: { school: "shade", bone: "mixamorigSpine2" },
  },
  golem: {
    species: "golem",
    path: FRONTIER_BEASTS.golem.path,
    fitScale: 1.67,
    idleHeight: 0.583,
    idleRate: 1,
    attack: { kind: "blow", at: 1.33 },
  },
  ettin: {
    species: "ettin",
    path: FRONTIER_BEASTS.ettin.path,
    fitScale: 1.55,
    idleHeight: 0.533,
    idleRate: 1,
    attack: { kind: "blow", at: 1.33 },
  },
  kappa: {
    species: "kappa",
    path: FRONTIER_BEASTS.kappa.path,
    fitScale: 1.4,
    idleHeight: 0.629,
    idleRate: 1,
    attack: { kind: "blow", at: 1.33 },
  },
  balrog: {
    species: "balrog",
    path: FRONTIER_BEASTS.balrog.path,
    fitScale: 1.6,
    idleHeight: 0.663,
    idleRate: 0.5,
    attack: { kind: "blow", at: 0.35 },
  },
  minotaur: {
    species: "minotaur",
    path: FRONTIER_BEASTS.minotaur.path,
    fitScale: 1.6,
    idleHeight: 0.583,
    idleRate: 0.45,
    attack: { kind: "blow", at: 0.85 },
  },
  ammit: {
    species: "ammit",
    path: FRONTIER_BEASTS.ammit.path,
    fitScale: 1.1,
    idleHeight: 0.827,
    idleRate: 0.75,
    attack: { kind: "blow", at: 0.7 },
  },
  basilisk: {
    species: "basilisk",
    path: FRONTIER_BEASTS.basilisk.path,
    fitScale: 1.6,
    idleHeight: 0.743,
    idleRate: 1,
    attack: { kind: "blow", at: 0.8 },
  },
  hydra: {
    species: "hydra",
    path: FRONTIER_BEASTS.hydra.path,
    fitScale: 1.15,
    idleHeight: 0.737,
    idleRate: 1,
    attack: { kind: "blow", at: 0.73 },
  },
  kitsune: {
    species: "kitsune",
    path: FRONTIER_BEASTS.kitsune.path,
    fitScale: 0.86,
    idleHeight: 1.148,
    idleRate: 1,
    attack: { kind: "blow", at: 1.13 },
  },
  tarrasque: {
    species: "tarrasque",
    path: FRONTIER_BEASTS.tarrasque.path,
    fitScale: 0.77,
    idleHeight: 0.94,
    idleRate: 1,
    attack: { kind: "blow", at: 0.83 },
  },
  banshee: {
    species: "banshee",
    path: FRONTIER_BEASTS.banshee.path,
    fitScale: 1.05,
    idleHeight: 1.208,
    idleRate: 0.45,
    attack: {
      kind: "spell",
      school: "fey",
      bone: "mixamorigRightHandIndex1",
      chargeFrom: 0.3,
      releaseAt: 0.8,
      endAt: 1.4,
    },
    aura: { school: "fey", bone: "mixamorigSpine2" },
  },
  lich: {
    species: "lich",
    path: FRONTIER_BEASTS.lich.path,
    fitScale: 1.05,
    idleHeight: 1.219,
    idleRate: 0.45,
    attack: {
      kind: "spell",
      school: "shade",
      bone: "mixamorigRightHandMiddle1",
      chargeFrom: 0.3,
      releaseAt: 0.8,
      endAt: 1.4,
    },
    aura: { school: "shade", bone: "mixamorigSpine2" },
  },
  warlock: {
    species: "warlock",
    path: FRONTIER_BEASTS.warlock.path,
    fitScale: 1.05,
    idleHeight: 1.198,
    idleRate: 0.45,
    attack: {
      kind: "spell",
      school: "shade",
      bone: "mixamorigRightHandMiddle1",
      chargeFrom: 0.3,
      releaseAt: 0.8,
      endAt: 1.4,
    },
    aura: { school: "shade", bone: "mixamorigSpine2" },
  },
  scout: stragglerSpec("scout", TroopType.Paladin, 2.861),
  knight: stragglerSpec("knight", TroopType.Knight, 1.667),
  archer: stragglerSpec("archer", TroopType.Archer, 1.68),
} as const satisfies Record<FrontierSpecies, RiggedBeastSpec>;

export function riggedBeastRenderScale(species: FrontierSpecies, scale: number): number {
  return scale * RIGGED_BEAST_SPECS[species].fitScale;
}

export function riggedBeastPlaceAt(
  category: StructureType,
  { beast, scale }: Pick<SiteBeast, "beast" | "scale">,
): { y: number; z: number; scale: number } {
  const { beastY, beastZ, largestBeastScale } = frontierSiteComposition(category);
  const { up, ahead } = { up: 0, ahead: 0, ...(RIGGED_BEAST_SPECS[beast] as RiggedBeastSpec).aloft };
  return { y: beastY + up, z: beastZ + ahead, scale: Math.min(scale, largestBeastScale) };
}

export function riggedBeastHeight(species: FrontierSpecies, scale: number): number {
  return RIGGED_BEAST_SPECS[species].idleHeight * riggedBeastRenderScale(species, scale);
}

export function riggedBeastCatalogName(species: FrontierSpecies): string {
  return beastOfModel(species).name;
}

const CROSSFADE_SECONDS = 0.18;
const GROWS_IN_SECONDS = 1.5;
const SPELL_REACH = 3;
const AURA_CULL_DISTANCE_SQ = 48 * 48;
const UP_AXIS = new Vector3(0, 1, 0);
const POINT_TMP = new Vector3();
const SNOUT_TMP = new Vector3();
const TARGET_TMP = new Vector3();
const DIRECTION_TMP = new Vector3();

let nextCasterId = 1;

function requireBone(root: Object3D, bone: string, species: FrontierSpecies): Object3D {
  const found = root.getObjectByName(bone);
  if (!found) throw new Error(`Rigged beast ${species} has no bone named ${bone}`);
  return found;
}

const POSE_REACH_IN_HEIGHTS = 2.5;

const riggedBeastReach = ({ idleHeight }: RiggedBeastSpec): Sphere =>
  new Sphere(new Vector3(0, idleHeight / 2, 0), idleHeight * POSE_REACH_IN_HEIGHTS);

function boundEveryPose(unplacedRoot: Object3D, reach: Readonly<Sphere>): void {
  unplacedRoot.updateMatrixWorld(true);
  unplacedRoot.traverse((node) => {
    if (node instanceof SkinnedMesh) {
      node.boundingSphere = reach.clone().applyMatrix4(node.matrixWorld.clone().invert());
    }
  });
}

function prepareRiggedBeastRoot(root: Object3D, castShadow = true): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.castShadow = castShadow;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials as Material[]) {
      material.transparent = false;
      material.depthWrite = true;
    }
  });
}

function resolveLayerMaterials(template: GLTF, layer: BeastLayer): Map<Material, Material> {
  const userData = template.scene.userData as {
    riggedLayerMaterials?: Partial<Record<BeastLayer, Map<Material, Material>>>;
  };
  userData.riggedLayerMaterials ??= {};
  const existing = userData.riggedLayerMaterials[layer];
  if (existing) return existing;

  const mapped = new Map<Material, Material>();
  template.scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (material instanceof MeshStandardMaterial && !mapped.has(material)) {
        mapped.set(material, createRiggedBeastLayerMaterial(material, layer));
      }
    }
  });
  userData.riggedLayerMaterials[layer] = mapped;
  return mapped;
}

export function disposeRiggedTemplate(root: Group): void {
  const { riggedLayerMaterials: layers = {} } = root.userData as {
    riggedLayerMaterials?: Partial<Record<BeastLayer, Map<Material, Material>>>;
  };
  for (const material of Object.values(layers).flatMap((layer) => [...layer.values()])) material.dispose();
  delete root.userData.riggedLayerMaterials;
  disposeSceneTemplates([root]);
}

export interface RiggedBeastActionOptions {
  readonly targetPosition?: Readonly<Vector3>;
  readonly returnToIdle?: boolean;
  readonly forceRestart?: boolean;
  readonly clip?: string;
  readonly rate?: number;
}

const blowMoment = (attack: RiggedAttackEffect | undefined): number | undefined => {
  if (!attack) return undefined;
  if (attack.kind === "blow" || attack.kind === "weapon") return attack.at;
  return attack.kind === "breath" ? attack.from : attack.releaseAt;
};

export class RiggedBeastActor {
  public readonly spec: RiggedBeastSpec;
  public readonly root: Object3D;
  public readonly motion: FightMotion;
  public readonly mixer: AnimationMixer;
  public readonly position = new Vector3();
  private readonly casterId = nextCasterId++;
  private readonly template: GLTF;
  private readonly baseMaterials = new Map<Mesh, Material | Material[]>();
  private readonly clips = new Map<string, AnimationAction>();
  private readonly attackBone: Object3D | null;
  private readonly auraBone: Object3D | null;
  private renderScale = 0;
  private grownScale = 0;
  private growthPerSecond = 0;
  private restRotationY = 0;
  private activeLayer: BeastLayer | "authored" = "authored";
  private combatTarget: Vector3 | null = null;
  private combatYaw: number | null = null;
  private playing: AnimationAction | null = null;
  private activeAction: BeastMotionAction = "idle";
  private effectShown = false;
  private returnToIdleAfterOneShot = false;
  private inFight = false;
  private walksInFight = false;
  private fallsInFight = false;
  private standing = 1;
  private disposed = false;

  constructor(template: GLTF, species: FrontierSpecies, options: { castShadow?: boolean; phaseOffset?: number } = {}) {
    this.template = template;
    this.spec = RIGGED_BEAST_SPECS[species];
    this.root = SkeletonUtils.clone(template.scene);
    this.motion = new FightMotion(this.root);
    prepareRiggedBeastRoot(this.root, options.castShadow ?? true);
    boundEveryPose(this.root, riggedBeastReach(this.spec));
    this.root.traverse((node) => {
      if (node instanceof Mesh) this.baseMaterials.set(node, node.material);
    });
    this.mixer = new AnimationMixer(this.root);
    for (const clip of template.animations) this.clips.set(clip.name, this.mixer.clipAction(clip));
    this.attackBone = "bone" in this.spec.attack ? requireBone(this.root, this.spec.attack.bone, species) : null;
    this.spec.hiddenParts?.forEach((name) => this.root.getObjectByName(name)?.removeFromParent());
    this.auraBone = this.spec.aura ? requireBone(this.root, this.spec.aura.bone, species) : null;
    this.playAction("idle");
    if (options.phaseOffset && this.playing) {
      this.mixer.setTime(options.phaseOffset);
    }
  }

  public setPlacement(position: Readonly<Vector3>, rotationY: number, scale: number, layer?: BeastLayer): void {
    this.position.copy(position);
    this.restRotationY = rotationY;
    this.root.position.copy(position);
    this.growTo(riggedBeastRenderScale(this.spec.species, scale));
    this.root.rotation.set(0, this.combatYaw ?? rotationY, 0);
    if (layer !== undefined && this.activeLayer !== layer) {
      this.applyLayer(layer);
    }
  }

  private growTo(scale: number): void {
    if (scale === this.grownScale) return;
    this.grownScale = scale;
    if (this.renderScale === 0) this.standAtScale(scale);
    else this.growthPerSecond = (scale - this.renderScale) / GROWS_IN_SECONDS;
  }

  private grow(seconds: number): void {
    if (this.renderScale === this.grownScale) return;
    const left = this.grownScale - this.renderScale;
    const step = this.growthPerSecond * seconds;
    this.standAtScale(Math.abs(step) >= Math.abs(left) ? this.grownScale : this.renderScale + step);
    markShadowCastersChanged();
  }

  private standAtScale(scale: number): void {
    this.renderScale = scale;
    this.root.scale.setScalar(scale);
  }

  public drawContact(contacts: GroundContacts, casts: boolean): void {
    contacts.walker(
      this.root,
      this.spec.idleHeight * 0.8,
      this.spec.idleHeight * 0.9,
      this.spec.idleHeight,
      casts,
      this.standing,
      undefined,
      this.motion.forward,
    );
  }

  public setCastShadow(castShadow: boolean): void {
    this.root.traverse((node) => {
      if (node instanceof Mesh) node.castShadow = castShadow;
    });
  }

  public playAction(action: BeastMotionAction, options: RiggedBeastActionOptions = {}): void {
    if (this.disposed) return;
    const variant =
      options.clip ?? (action === "idle" ? action : (pickClipVariant([...this.clips.keys()], action) ?? action));
    const next = this.clips.get(variant) ?? this.clips.get("idle");
    if (!next) return;
    const busy = !options.forceRestart && this.playing === next && next.isRunning();
    if (busy) return;
    if (options.targetPosition) {
      this.combatTarget = (this.combatTarget ?? new Vector3()).copy(options.targetPosition);
      this.combatYaw = worldYawBetween(this.position, options.targetPosition, this.root.rotation.y);
      this.root.rotation.set(0, this.combatYaw, 0);
    } else if (action === "idle" && !this.inFight) {
      const before = this.root.rotation.y;
      const turnsBack = this.combatYaw !== null;
      this.combatTarget = null;
      this.combatYaw = null;
      this.root.rotation.set(0, this.restRotationY, 0);
      if (turnsBack) this.motion.turnFrom(before - this.restRotationY, TURN_SECONDS);
    }
    const looping = next === this.clips.get("idle");
    next.reset();
    next.setLoop(looping ? LoopRepeat : LoopOnce, looping ? Infinity : 1);
    next.clampWhenFinished = !looping;
    if (this.playing && this.playing !== next) next.crossFadeFrom(this.playing, CROSSFADE_SECONDS, false);
    next.timeScale = options.rate ?? (looping ? this.spec.idleRate : 1);
    next.play();
    this.playing = next;
    this.activeAction = next === this.clips.get(variant) ? action : "idle";
    this.effectShown = false;
    this.returnToIdleAfterOneShot = Boolean(options.returnToIdle && !looping && action !== "death");
  }

  public get reachByLook(): Reach {
    const { attack } = this.spec;
    if (attack.kind === "weapon") return attack.reach;
    return attack.kind === "blow" ? "melee" : "spell";
  }

  public get fightTiming(): Omit<FighterTiming, "reach" | "walksUp"> {
    const clipOf = (name: string) => this.clips.get(name)?.getClip();
    const death = clipOf("death");
    return {
      strikes: clipVariantsOf([...this.clips.keys()], "attack").map((name) => ({
        clip: name,
        blowAt:
          blowMoment(name === "attack" ? this.spec.attack : this.spec.attackVariants?.[name]) ??
          strikeHitTime(clipOf(name)!),
        seconds: clipOf(name)!.duration,
      })),
      hitSeconds: clipOf("hit")?.duration ?? 0,
      fallLiesAt: death ? fallLandsTime(death) : 0,
    };
  }

  public get ownPace(): OwnPace | undefined {
    const { walksUp, fitScale } = this.spec;
    if (!walksUp) return undefined;
    const size = this.renderScale / fitScale;
    return {
      ...walksUp,
      unitsPerSecond: walksUp.unitsPerSecond * size,
      stopsBefore: (walksUp.stopsBefore * (1 + size)) / 2,
    };
  }

  public facesInFight(foe: Readonly<Vector3>): void {
    const before = this.root.rotation.y;
    this.inFight = true;
    this.combatTarget = (this.combatTarget ?? new Vector3()).copy(foe);
    this.combatYaw = worldYawBetween(this.position, foe, before);
    this.root.rotation.set(0, this.combatYaw, 0);
    this.motion.turnFrom(before - this.combatYaw, TURN_SECONDS);
  }

  public walkInFight(walk: WalkUp, go: typeof goToFoe): void {
    const clip = this.clips.get(walk.clip);
    if (!clip) return;
    clip.reset().setLoop(LoopRepeat, Infinity);
    clip.timeScale = walk.rate;
    if (this.playing) clip.crossFadeFrom(this.playing, CROSSFADE_SECONDS, false);
    this.playing = clip.play();
    this.activeAction = "idle";
    this.returnToIdleAfterOneShot = false;
    this.walksInFight = true;
    go(this.motion, walk, () => {
      this.walksInFight = false;
      if (this.playing === clip) this.playAction("idle", { forceRestart: true });
    });
  }

  public standAtHome(): void {
    this.walksInFight = false;
    this.motion.standAtHome();
  }

  public leaveFight(): void {
    this.inFight = false;
    if (!this.isPlayingDeath() && !this.isInCombat()) this.playAction("idle", { forceRestart: true });
  }

  public abandonFight(): void {
    this.inFight = false;
    this.fallsInFight = false;
  }

  public isInCombat(): boolean {
    return this.inFight || this.walksInFight || this.returnToIdleAfterOneShot || this.awaitsDeath();
  }

  public awaitFall(): void {
    this.fallsInFight = true;
  }

  public fall({ rate, from } = { rate: 1, from: 0 }, targetPosition?: Readonly<Vector3>): void {
    this.fallsInFight = false;
    if (!this.hasAction("death")) return;
    this.playAction("death", { rate, targetPosition, forceRestart: true });
    if (this.playing) this.playing.time = from;
  }

  public awaitsDeath(): boolean {
    return this.fallsInFight;
  }

  public hasAction(action: BeastMotionAction): boolean {
    return clipVariantsOf([...this.clips.keys()], action).length > 0;
  }

  public isPlayingDeath(): boolean {
    return this.activeAction === "death";
  }

  public hasFallen(): boolean {
    return this.isPlayingDeath() && this.playing !== null && hasLanded(this.playing);
  }

  public sink(seconds: number): boolean {
    this.standing -= seconds / GOES_OUT_SECONDS;
    if (this.standing <= 0) return false;
    this.root.position.y = this.position.y - this.spec.idleHeight * this.renderScale * sunkShare(this.standing);
    markShadowCastersChanged();
    return true;
  }

  public update(deltaSeconds: number, effects: RiggedBeastEffects | null, emitAura = true): void {
    this.grow(deltaSeconds);
    this.mixer.update(this.motion.update(deltaSeconds));
    if (this.returnToIdleAfterOneShot && this.playing && !this.playing.isRunning()) {
      this.returnToIdleAfterOneShot = false;
      this.playAction("idle", { forceRestart: true });
      return;
    }
    if (deltaSeconds <= 0 || !effects) return;
    if (emitAura && !this.isPlayingDeath()) this.showAura(effects, deltaSeconds);
    this.showAttack(effects, deltaSeconds);
    this.showFall(effects);
  }

  public dispose(): void {
    this.disposed = true;
    this.abandonFight();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.root.removeFromParent();
    markShadowCastersChanged();
    releaseDrawnObject(this.root);
  }

  private applyLayer(layer: BeastLayer): void {
    this.activeLayer = layer;
    const mapped = resolveLayerMaterials(this.template, layer);
    for (const [mesh, original] of this.baseMaterials) {
      if (Array.isArray(original)) {
        mesh.material = original.map((material) => mapped.get(material) ?? material);
      } else {
        mesh.material = mapped.get(original) ?? original;
      }
    }
  }

  private showAura(effects: RiggedBeastEffects, deltaSeconds: number): void {
    if (!this.spec.aura || !this.auraBone) return;
    effects.shimmer(this.spec.aura.school, this.auraBone.getWorldPosition(POINT_TMP), this.renderScale, deltaSeconds);
  }

  private showAttack(effects: RiggedBeastEffects, deltaSeconds: number): void {
    if (this.activeAction !== "attack" || !this.playing || !this.playing.isRunning()) return;
    const clip = this.playing.getClip().name;
    const attack = clip === "attack" ? this.spec.attack : this.spec.attackVariants?.[clip];
    if (!attack || attack.kind === "weapon" || attack.kind === "blow") return;
    const scale = this.renderScale;
    const seconds = this.playing.time;
    const yaw = this.root.rotation.y;

    if (!this.attackBone) return;
    if (attack.kind === "breath") {
      if (seconds < attack.from || seconds > attack.to) return;
      const [x, y, z] = attack.mouth;
      const mouth = this.attackBone.localToWorld(POINT_TMP.set(x, y, z));
      const snout = this.attackBone.getWorldPosition(SNOUT_TMP).sub(mouth).negate().normalize();
      if (this.combatTarget) {
        DIRECTION_TMP.copy(this.combatTarget).sub(mouth).normalize();
      } else {
        DIRECTION_TMP.set(0, -0.32, 1).normalize().applyAxisAngle(UP_AXIS, yaw);
      }
      effects.breathe(
        this.casterId,
        mouth,
        snout.lerp(DIRECTION_TMP, 0.5).normalize(),
        scale,
        this.position.y,
        deltaSeconds,
      );
      return;
    }
    const origin = this.attackBone.getWorldPosition(POINT_TMP);
    if (seconds < attack.chargeFrom || seconds > attack.endAt) return;
    if (seconds < attack.releaseAt) {
      effects.charge(this.casterId, attack.school, origin, scale, deltaSeconds);
      return;
    }
    const target = this.resolveSpellTarget(origin, yaw);
    effects.channel(this.casterId, attack.school, origin, target, scale, deltaSeconds, !this.effectShown);
    this.effectShown = true;
  }

  private resolveSpellTarget(hand: Readonly<Vector3>, yaw: number): Vector3 {
    if (this.combatTarget) return TARGET_TMP.copy(this.combatTarget);
    DIRECTION_TMP.set(0, -0.3, 1).normalize().applyAxisAngle(UP_AXIS, yaw);
    const toGround = (hand.y - this.position.y) / -DIRECTION_TMP.y;
    const reach = Math.min(toGround, SPELL_REACH * this.renderScale);
    return TARGET_TMP.copy(hand).addScaledVector(DIRECTION_TMP, reach);
  }

  private showFall(effects: RiggedBeastEffects): void {
    if (this.effectShown || !this.isPlayingDeath() || !this.playing || !hasLanded(this.playing)) return;
    this.effectShown = true;
    effects.dust(this.position, this.renderScale);
  }
}

const hasLanded = (death: AnimationAction): boolean => death.time >= fallLandsTime(death.getClip());

export interface WorldRiggedBeastPlacement {
  readonly species: FrontierSpecies;
  readonly position: Readonly<Vector3>;
  readonly rotationY: number;
  readonly scale: number;
  readonly layer: BeastLayer;
}

export interface RiggedBeastLayerOptions {
  readonly camera: Camera;
  readonly compilePipelines?: PipelineCompiler;
  readonly shadowsEnabled?: boolean;
  readonly onSinks?: (position: Readonly<Vector3>) => void;
}

const phaseOffsetForEntity = (entityId: ID): number => ((Number(entityId) * 2.399963) % 3.1) + 0.1;

export class RiggedBeastLayer {
  public readonly group = new Group();
  private readonly templates = new Map<FrontierSpecies, { gltf: GLTF; ready: Set<ReturnType<typeof beastProgram>> }>();
  private readonly templatePromises = new Map<FrontierSpecies, Promise<GLTF>>();
  private readonly actors = new Map<ID, RiggedBeastActor>();
  private readonly freeing = new Set<PetFreeing>();
  private readonly sites = new WeakMap<RiggedBeastActor, ID>();
  private readonly dying = new Set<RiggedBeastActor>();
  private readonly sinking = new Set<RiggedBeastActor>();
  private readonly compilePipelines?: PipelineCompiler;
  private effects?: RiggedBeastEffects;
  private visible = true;
  private shadowsEnabled: boolean;
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    private readonly options: RiggedBeastLayerOptions,
  ) {
    this.group.name = "rigged-frontier-beasts";
    this.compilePipelines = options.compilePipelines;
    this.shadowsEnabled = options.shadowsEnabled ?? true;
    scene.add(this.group);
  }

  public hasSpecies(species: FrontierSpecies, depth: BeastLayer): boolean {
    return this.templates.get(species)?.ready.has(beastProgram(depth)) ?? false;
  }

  public async prewarmEffects(): Promise<void> {
    if (this.disposed || this.effects) return;
    await this.attackEffects().compile(this.compilePipelines);
  }

  public async ensureSpecies(species: FrontierSpecies, depth: BeastLayer = 0): Promise<GLTF | undefined> {
    if (this.disposed) return undefined;
    const cached = this.templates.get(species);
    const program = beastProgram(depth);
    if (cached?.ready.has(program)) return cached.gltf;
    const existing = this.templatePromises.get(species);
    if (existing) {
      await existing;
      return this.ensureSpecies(species, depth);
    }
    const path = qualityModelPath(RIGGED_BEAST_SPECS[species].path);
    const source = cached ? Promise.resolve(cached.gltf) : gltfLoader.loadAsync(path);
    const loaded = source
      .then(async (gltf) => {
        if (this.disposed) {
          if (!cached) disposeRiggedTemplate(gltf.scene);
          return gltf;
        }
        const template = cached ?? { gltf, ready: new Set<ReturnType<typeof beastProgram>>() };
        if (!cached) {
          this.attackEffects();
          prepareRiggedBeastRoot(gltf.scene, this.shadowsEnabled);
          this.templates.set(species, template);
        }
        await this.compileTemplateLayer(gltf, depth);
        template.ready.add(program);
        return gltf;
      })
      .finally(() => {
        this.templatePromises.delete(species);
      });
    const pending = warnIfModelLoadStalls(loaded, path);
    this.templatePromises.set(species, pending);
    return pending;
  }

  public mount(entityId: ID, placement: WorldRiggedBeastPlacement): boolean {
    if (this.disposed) return false;
    const loaded = this.templates.get(placement.species);
    if (!loaded?.ready.has(beastProgram(placement.layer))) return false;
    const template = loaded.gltf;

    const existing = this.actors.get(entityId);
    if (existing && existing.spec.species === placement.species) {
      existing.setPlacement(placement.position, placement.rotationY, placement.scale, placement.layer);
      return true;
    }
    if (existing) {
      existing.dispose();
      this.actors.delete(entityId);
    }

    const actor = new RiggedBeastActor(template, placement.species, {
      castShadow: this.shadowsEnabled,
      phaseOffset: phaseOffsetForEntity(entityId),
    });
    actor.setPlacement(placement.position, placement.rotationY, placement.scale, placement.layer);
    this.group.add(actor.root);
    markShadowCastersChanged();
    this.sites.set(actor, entityId);
    this.actors.set(entityId, actor);
    return true;
  }

  public freePet(site: ID, pet: VillagePet, at: Vector3, home: Vector3 | undefined, reduced: boolean) {
    if (this.disposed || !this.visible) return;
    const beast =
      this.actors.get(site) ?? [...this.dying, ...this.sinking].find((actor) => this.sites.get(actor) === site);
    if (beast) {
      this.actors.delete(site);
      this.dying.delete(beast);
      this.sinking.delete(beast);
    }
    const freeing = new PetFreeing(pet, at, home, beast, reduced);
    this.group.add(freeing.root);
    this.freeing.add(freeing);
  }

  public unmount(entityId: ID): void {
    const actor = this.actors.get(entityId);
    if (!actor) return;
    this.actors.delete(entityId);
    if (!this.visible) actor.dispose();
    else if (actor.hasFallen()) this.startSinking(actor);
    else if (actor.isPlayingDeath() || actor.awaitsDeath()) this.dying.add(actor);
    else actor.dispose();
  }

  public fighter(entityId: ID, foe: Readonly<Vector3>, fallsInFight: boolean): Fighter | undefined {
    const actor = this.actors.get(entityId);
    if (!actor) return undefined;
    const fighter = riggedBeastFighter(actor, actor.reachByLook, foe);
    if (!fallsInFight) return fighter;
    actor.awaitFall();
    return {
      ...fighter,
      fightOver: () => {
        actor.abandonFight();
        fighter.fightOver?.();
      },
    };
  }

  public forEachMountedEntityId(callback: (entityId: ID) => void): void {
    for (const entityId of this.actors.keys()) callback(entityId);
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.group.visible = visible;
    if (!visible) for (const actor of [...this.actors.values(), ...this.dying]) actor.abandonFight();
    this.effects?.setVisible(visible);
    if (!visible) this.clearDying();
  }

  public drawContacts(contacts: GroundContacts): void {
    if (!this.visible) return;
    for (const actor of this.actors.values()) actor.drawContact(contacts, this.shadowsEnabled);
    for (const actor of this.dying) actor.drawContact(contacts, this.shadowsEnabled);
    for (const actor of this.sinking) actor.drawContact(contacts, this.shadowsEnabled);
  }

  public setShadowsEnabled(enabled: boolean): void {
    this.shadowsEnabled = enabled;
    for (const actor of this.actors.values()) actor.setCastShadow(enabled);
    for (const actor of [...this.dying, ...this.sinking]) actor.setCastShadow(enabled);
  }

  public update(deltaSeconds: number, visibility?: AnimationVisibilityContext, animationsPaused = false): void {
    if (this.disposed || animationsPaused || !this.visible) return;
    for (const moment of this.freeing) {
      if (moment.step(deltaSeconds)) continue;
      moment.dispose();
      this.freeing.delete(moment);
    }
    if (!this.effects || (this.actors.size === 0 && this.dying.size === 0 && this.sinking.size === 0)) return;

    const maxDistSq =
      visibility?.maxDistance !== undefined ? visibility.maxDistance * visibility.maxDistance : Infinity;
    const cameraPos = visibility?.cameraPosition;
    for (const actor of this.actors.values()) {
      if (!isActorVisible(actor.position, visibility, maxDistSq)) {
        if (actor.isInCombat()) actor.update(deltaSeconds, null, false);
        continue;
      }
      const emitAura = !cameraPos || cameraPos.distanceToSquared(actor.position) <= AURA_CULL_DISTANCE_SQ;
      actor.update(deltaSeconds, this.effects, emitAura);
    }
    for (const actor of this.sinking) {
      actor.update(deltaSeconds, this.effects, false);
      if (actor.sink(deltaSeconds)) continue;
      actor.dispose();
      this.sinking.delete(actor);
    }
    for (const actor of this.dying) {
      actor.update(deltaSeconds, this.effects, false);
      if (actor.awaitsDeath() || (actor.isPlayingDeath() && !actor.hasFallen())) continue;
      this.dying.delete(actor);
      if (actor.isPlayingDeath()) this.startSinking(actor);
      else actor.dispose();
    }
    this.effects.update(deltaSeconds);
  }

  public clear(): void {
    for (const actor of this.actors.values()) actor.dispose();
    this.actors.clear();
    this.clearDying();
    this.effects?.clear();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    this.effects?.dispose();
    for (const { gltf } of this.templates.values()) disposeRiggedTemplate(gltf.scene);
    this.templates.clear();
    this.templatePromises.clear();
    this.group.removeFromParent();
  }

  private async compileTemplateLayer(gltf: GLTF, depth: BeastLayer): Promise<void> {
    if (!this.compilePipelines) return;
    const layer = resolveLayerMaterials(gltf, depth);
    if (!layer.size) return;
    const sample = new Group();
    gltf.scene.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const mesh = node.clone(false);
      mesh.material = Array.isArray(node.material)
        ? node.material.map((material) => layer.get(material) ?? material)
        : (layer.get(node.material) ?? node.material);
      sample.add(mesh);
    });
    await this.compilePipelines(sample, this.scene);
  }

  private attackEffects() {
    if (!this.effects) {
      this.effects = new RiggedBeastEffects(this.scene, this.options.camera);
      this.effects.setVisible(this.visible);
    }
    return this.effects;
  }

  private startSinking(actor: RiggedBeastActor): void {
    this.sinking.add(actor);
    this.options.onSinks?.(actor.position);
  }

  private clearDying(): void {
    for (const moment of this.freeing) moment.dispose();
    this.freeing.clear();
    for (const actor of [...this.dying, ...this.sinking]) actor.dispose();
    this.dying.clear();
    this.sinking.clear();
  }
}

function isActorVisible(
  position: Readonly<Vector3>,
  visibility: AnimationVisibilityContext | undefined,
  maxDistSq: number,
): boolean {
  if (!visibility) return true;
  if (visibility.cameraPosition && visibility.cameraPosition.distanceToSquared(position) > maxDistSq) return false;
  return visibility.visibilityManager?.isPointVisible(position) ?? true;
}

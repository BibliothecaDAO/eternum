import { beastOfModel, type ID } from "@bibliothecadao/types";
import {
  AnimationMixer,
  Group,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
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
import type { FighterTiming, Reach } from "@/three/combat/fight-choreography";
import { fallLandsTime, strikeHitTime } from "@/three/utils/clip-moments";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { warnIfModelLoadStalls } from "@/three/utils/model-load-watch";
import { worldYawBetween } from "@/three/utils/unit-facing";
import { clipVariantsOf, pickClipVariant } from "../characters/clip-variants";
import { FRONTIER_BEASTS, RIGGED_FRONTIER_BEAST_SPECIES, type RiggedBeastSpecies } from "./frontier-beast";
import { createRiggedBeastLayerMaterial, type BeastLayer } from "./frontier-model";
import { RiggedBeastEffects, type SpellSchool } from "./rigged-beast-effects";

const BEAST_MOTION_ACTIONS = ["idle", "attack", "hit", "death"] as const;
export type BeastMotionAction = (typeof BEAST_MOTION_ACTIONS)[number];
export const isBeastMotionAction = (name: string): name is BeastMotionAction =>
  BEAST_MOTION_ACTIONS.some((action) => action === name);

export type RiggedAttackEffect =
  | { readonly kind: "blow"; readonly at: number; readonly point: readonly [number, number, number] }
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
    };

export interface RiggedBeastSpec {
  readonly species: RiggedBeastSpecies;
  readonly path: string;
  readonly fitScale: number;
  readonly idleHeight: number;
  readonly attack: RiggedAttackEffect;
  readonly attackVariants?: Readonly<Record<string, RiggedAttackEffect>>;
  readonly aura?: { readonly school: SpellSchool; readonly bone: string };
}

export const RIGGED_BEAST_SPECS = {
  troll: {
    species: "troll",
    path: FRONTIER_BEASTS.troll.path,
    fitScale: 1.7 / 0.85,
    idleHeight: 0.57,
    attack: { kind: "blow", at: 0.97, point: [0.329, 0.077, 0.374] },
    attackVariants: {
      attack_2: { kind: "blow", at: 1.5, point: [-0.029, 0.034, -0.254] },
      attack_3: { kind: "blow", at: 2.73, point: [0.057, 0.001, 0.721] },
    },
  },
  cyclops: {
    species: "cyclops",
    path: FRONTIER_BEASTS.cyclops.path,
    fitScale: 1.35,
    idleHeight: 0.577,
    attack: { kind: "blow", at: 1.33, point: [-0.142, 0.143, 0.696] },
  },
  golem: {
    species: "golem",
    path: FRONTIER_BEASTS.golem.path,
    fitScale: 1.5 / 0.85,
    idleHeight: 0.66,
    attack: { kind: "blow", at: 1.33, point: [-0.145, 0.343, 0.756] },
  },
  wyvern: {
    species: "wyvern",
    path: FRONTIER_BEASTS.wyvern.path,
    fitScale: 0.85,
    idleHeight: 0.924,
    attack: { kind: "breath", bone: "mixamorigHead", mouth: [10.7, 5.3, -5.9], from: 0.85, to: 1.85 },
  },
  "dark-fey": {
    species: "dark-fey",
    path: FRONTIER_BEASTS["dark-fey"].path,
    fitScale: 1,
    idleHeight: 1.337,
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
    fitScale: 1,
    idleHeight: 1.031,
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
} as const satisfies Record<RiggedBeastSpecies, RiggedBeastSpec>;

export const RIGGED_BEAST_LIST: readonly RiggedBeastSpec[] = RIGGED_FRONTIER_BEAST_SPECIES.map(
  (species) => RIGGED_BEAST_SPECS[species],
);

export function riggedBeastRenderScale(species: RiggedBeastSpecies, catalogScale: number): number {
  return catalogScale * RIGGED_BEAST_SPECS[species].fitScale;
}

export function riggedBeastHeight(species: RiggedBeastSpecies, catalogScale: number): number {
  return RIGGED_BEAST_SPECS[species].idleHeight * riggedBeastRenderScale(species, catalogScale);
}

export function riggedBeastCatalogName(species: RiggedBeastSpecies): string {
  return beastOfModel(species).name;
}

const CROSSFADE_SECONDS = 0.18;
const SPELL_REACH = 3;
const AURA_CULL_DISTANCE_SQ = 48 * 48;
const UP_AXIS = new Vector3(0, 1, 0);
const FORWARD_TMP = new Vector3();
const POINT_TMP = new Vector3();
const SNOUT_TMP = new Vector3();
const TARGET_TMP = new Vector3();
const DIRECTION_TMP = new Vector3();

let nextCasterId = 1;

function requireBone(root: Object3D, bone: string, species: RiggedBeastSpecies): Object3D {
  const found = root.getObjectByName(bone);
  if (!found) throw new Error(`Rigged beast ${species} has no bone named ${bone}`);
  return found;
}

function prepareRiggedBeastRoot(root: Object3D, castShadow = true): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.castShadow = castShadow;
    node.frustumCulled = false;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials as Material[]) {
      material.transparent = false;
      material.depthWrite = true;
    }
  });
}

function resolveLayerMaterials(template: GLTF, layer: BeastLayer): Map<Material, Material> | null {
  if (layer === 0) return null;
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

export function disposeRiggedTemplate(root: Object3D): void {
  const geometries = new Set<Mesh["geometry"]>();
  const materials = new Set<Material & { map?: { dispose(): void } | null }>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    geometries.add(node.geometry);
    const list = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of list) materials.add(material as Material & { map?: { dispose(): void } | null });
  });
  const layerCache = (root.userData as { riggedLayerMaterials?: Partial<Record<BeastLayer, Map<Material, Material>>> })
    .riggedLayerMaterials;
  if (layerCache) {
    for (const table of Object.values(layerCache)) {
      if (!table) continue;
      for (const material of table.values()) material.dispose();
    }
    delete (root.userData as { riggedLayerMaterials?: unknown }).riggedLayerMaterials;
  }
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    material.map?.dispose();
    material.dispose();
  }
}

export interface RiggedBeastActionOptions {
  readonly targetPosition?: Readonly<Vector3>;
  readonly returnToIdle?: boolean;
  readonly forceRestart?: boolean;
  readonly clip?: string;
  readonly rate?: number;
}

export interface BeastFall {
  readonly targetPosition?: Readonly<Vector3>;
  readonly strikesBack?: boolean;
  readonly onFall?: () => void;
}

const blowMoment = (attack: RiggedAttackEffect | undefined): number | undefined => {
  if (!attack) return undefined;
  if (attack.kind === "blow") return attack.at;
  return attack.kind === "breath" ? attack.from : attack.releaseAt;
};

export class RiggedBeastActor {
  public readonly spec: RiggedBeastSpec;
  public readonly root: Object3D;
  public readonly mixer: AnimationMixer;
  public readonly position = new Vector3();
  private readonly casterId = nextCasterId++;
  private readonly template: GLTF;
  private readonly baseMaterials = new Map<Mesh, Material | Material[]>();
  private readonly clips = new Map<string, AnimationAction>();
  private readonly attackBone: Object3D | null;
  private readonly auraBone: Object3D | null;
  private renderScale = 1;
  private restRotationY = 0;
  private activeLayer: BeastLayer = 0;
  private combatTarget: Vector3 | null = null;
  private combatYaw: number | null = null;
  private playing: AnimationAction | null = null;
  private activeAction: BeastMotionAction = "idle";
  private effectShown = false;
  private returnToIdleAfterOneShot = false;
  private waitingForBlow = false;
  private strikingBack = false;
  private onFall: (() => void) | null = null;

  constructor(
    template: GLTF,
    species: RiggedBeastSpecies,
    options: { castShadow?: boolean; phaseOffset?: number } = {},
  ) {
    this.template = template;
    this.spec = RIGGED_BEAST_SPECS[species];
    this.root = SkeletonUtils.clone(template.scene);
    prepareRiggedBeastRoot(this.root, options.castShadow ?? true);
    this.root.traverse((node) => {
      if (node instanceof Mesh) this.baseMaterials.set(node, node.material);
    });
    this.mixer = new AnimationMixer(this.root);
    for (const clip of template.animations) this.clips.set(clip.name, this.mixer.clipAction(clip));
    this.attackBone = this.spec.attack.kind === "blow" ? null : requireBone(this.root, this.spec.attack.bone, species);
    this.auraBone = this.spec.aura ? requireBone(this.root, this.spec.aura.bone, species) : null;
    this.playAction("idle");
    if (options.phaseOffset && this.playing) {
      this.mixer.setTime(options.phaseOffset);
    }
  }

  public setPlacement(
    position: Readonly<Vector3>,
    rotationY: number,
    catalogScale: number,
    layer: BeastLayer = 0,
  ): void {
    this.position.copy(position);
    this.restRotationY = rotationY;
    this.renderScale = riggedBeastRenderScale(this.spec.species, catalogScale);
    this.root.position.copy(position);
    this.root.scale.setScalar(this.renderScale);
    this.root.rotation.set(0, this.combatYaw ?? rotationY, 0);
    if (this.activeLayer !== layer) {
      this.applyLayer(layer);
    }
  }

  public setCastShadow(castShadow: boolean): void {
    this.root.traverse((node) => {
      if (node instanceof Mesh) node.castShadow = castShadow;
    });
  }

  public playAction(action: BeastMotionAction, options: RiggedBeastActionOptions = {}): void {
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
    } else if (action === "idle") {
      this.combatTarget = null;
      this.combatYaw = null;
      this.root.rotation.set(0, this.restRotationY, 0);
    }
    const looping = next === this.clips.get("idle");
    next.reset();
    next.setLoop(looping ? LoopRepeat : LoopOnce, looping ? Infinity : 1);
    next.clampWhenFinished = !looping;
    if (this.playing && this.playing !== next) next.crossFadeFrom(this.playing, CROSSFADE_SECONDS, false);
    next.timeScale = options.rate ?? 1;
    next.play();
    this.playing = next;
    this.activeAction = next === this.clips.get(variant) ? action : "idle";
    this.effectShown = false;
    this.returnToIdleAfterOneShot = Boolean(options.returnToIdle && !looping && action !== "death");
  }

  public get reachByLook(): Reach {
    return this.spec.attack.kind === "blow" ? "melee" : "ranged";
  }

  public get fightTiming(): Omit<FighterTiming, "reach"> {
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

  public abandonFight(): void {
    this.waitingForBlow = false;
    this.strikingBack = false;
    this.fallen();
  }

  public isInCombat(): boolean {
    return this.returnToIdleAfterOneShot || this.awaitsDeath();
  }

  public fallAt(blow: Promise<void> | null, fall: BeastFall = {}): void {
    this.onFall = fall.onFall ?? null;
    if (!blow) return this.takeBlow(fall);
    this.waitingForBlow = true;
    if (!fall.strikesBack) this.playAction("attack", { targetPosition: fall.targetPosition, forceRestart: true });
    void blow.then(() => {
      if (this.waitingForBlow) this.takeBlow(fall);
    });
  }

  private takeBlow({ targetPosition, strikesBack }: BeastFall): void {
    this.waitingForBlow = false;
    if (strikesBack && this.hasAction("attack")) return this.strikeBack(targetPosition);
    this.startFalling(targetPosition);
  }

  private strikeBack(targetPosition?: Readonly<Vector3>): void {
    this.strikingBack = true;
    this.playAction("attack", { targetPosition, forceRestart: true });
  }

  private startFalling(targetPosition?: Readonly<Vector3>): void {
    this.waitingForBlow = false;
    this.strikingBack = false;
    if (this.hasAction("death")) this.playAction("death", { targetPosition });
    this.fallen();
  }

  private fallen(): void {
    const onFall = this.onFall;
    this.onFall = null;
    onFall?.();
  }

  public awaitsDeath(): boolean {
    return this.waitingForBlow || this.strikingBack;
  }

  public hasAction(action: BeastMotionAction): boolean {
    return clipVariantsOf([...this.clips.keys()], action).length > 0;
  }

  public isPlayingDeath(): boolean {
    return this.activeAction === "death";
  }

  public isDeathFinished(): boolean {
    const death = this.playing;
    if (!this.isPlayingDeath() || !death) return false;
    return !death.isRunning() || death.time >= death.getClip().duration - 0.02;
  }

  public update(deltaSeconds: number, effects: RiggedBeastEffects | null, emitAura = true): void {
    this.mixer.update(deltaSeconds);
    if (this.strikingBack && this.playing && !this.playing.isRunning()) {
      this.startFalling(this.combatTarget ?? undefined);
      return;
    }
    if (this.returnToIdleAfterOneShot && this.playing && !this.playing.isRunning()) {
      this.returnToIdleAfterOneShot = false;
      this.combatTarget = null;
      this.combatYaw = null;
      this.playAction("idle", { forceRestart: true });
      return;
    }
    if (deltaSeconds <= 0 || !effects) return;
    if (emitAura && !this.isPlayingDeath()) this.showAura(effects, deltaSeconds);
    this.showAttack(effects, deltaSeconds);
    this.showFall(effects);
  }

  public dispose(): void {
    this.abandonFight();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.root.removeFromParent();
    releaseDrawnObject(this.root);
  }

  private applyLayer(layer: BeastLayer): void {
    this.activeLayer = layer;
    const mapped = resolveLayerMaterials(this.template, layer);
    for (const [mesh, original] of this.baseMaterials) {
      if (!mapped) {
        mesh.material = original;
      } else if (Array.isArray(original)) {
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
    if (!attack) return;
    const scale = this.renderScale;
    const seconds = this.playing.time;
    const yaw = this.root.rotation.y;

    if (attack.kind === "blow") {
      if (this.effectShown || seconds < attack.at) return;
      this.effectShown = true;
      const [x, y, z] = attack.point;
      POINT_TMP.set(x, y, z).multiplyScalar(scale).applyAxisAngle(UP_AXIS, yaw).add(this.position);
      FORWARD_TMP.set(0, 0, 1).applyAxisAngle(UP_AXIS, yaw);
      effects.impact(POINT_TMP, FORWARD_TMP, scale, "physical");
      return;
    }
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
  readonly species: RiggedBeastSpecies;
  readonly position: Readonly<Vector3>;
  readonly rotationY: number;
  readonly catalogScale: number;
  readonly layer: BeastLayer;
}

export interface RiggedBeastLayerOptions {
  readonly camera: Camera;
  readonly compilePipelines?: PipelineCompiler;
  readonly shadowsEnabled?: boolean;
}

const phaseOffsetForEntity = (entityId: ID): number => ((Number(entityId) * 2.399963) % 3.1) + 0.1;

export class RiggedBeastLayer {
  public readonly group = new Group();
  private readonly templates = new Map<RiggedBeastSpecies, GLTF>();
  private readonly templatePromises = new Map<RiggedBeastSpecies, Promise<GLTF>>();
  private readonly actors = new Map<ID, RiggedBeastActor>();
  private readonly dying = new Set<RiggedBeastActor>();
  private readonly compilePipelines?: PipelineCompiler;
  private readonly effects: RiggedBeastEffects;
  private effectsCompiled = false;
  private visible = true;
  private shadowsEnabled: boolean;
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    options: RiggedBeastLayerOptions,
  ) {
    this.group.name = "rigged-frontier-beasts";
    this.compilePipelines = options.compilePipelines;
    this.shadowsEnabled = options.shadowsEnabled ?? true;
    scene.add(this.group);
    this.effects = new RiggedBeastEffects(scene, options.camera);
  }

  public hasSpecies(species: RiggedBeastSpecies): boolean {
    return this.templates.has(species);
  }

  public async prewarmAll(): Promise<void> {
    if (this.disposed) return;
    await this.ensureEffectsCompiled();
    for (const species of RIGGED_FRONTIER_BEAST_SPECIES) {
      if (this.disposed) return;
      if (this.templates.has(species)) continue;
      await this.ensureSpecies(species);
    }
  }

  public async ensureSpecies(species: RiggedBeastSpecies): Promise<GLTF | undefined> {
    if (this.disposed) return undefined;
    const cached = this.templates.get(species);
    if (cached) return cached;
    const existing = this.templatePromises.get(species);
    if (existing) return existing;

    const path = RIGGED_BEAST_SPECS[species].path;
    const loaded = gltfLoader
      .loadAsync(path)
      .then(async (gltf) => {
        if (this.disposed) {
          disposeRiggedTemplate(gltf.scene);
          return gltf;
        }
        prepareRiggedBeastRoot(gltf.scene, this.shadowsEnabled);
        await this.compileTemplateLayers(gltf);
        if (this.disposed) {
          disposeRiggedTemplate(gltf.scene);
          return gltf;
        }
        this.templates.set(species, gltf);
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
    const template = this.templates.get(placement.species);
    if (!template) return false;

    const existing = this.actors.get(entityId);
    if (existing && existing.spec.species === placement.species) {
      existing.setPlacement(placement.position, placement.rotationY, placement.catalogScale, placement.layer);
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
    actor.setPlacement(placement.position, placement.rotationY, placement.catalogScale, placement.layer);
    this.group.add(actor.root);
    this.actors.set(entityId, actor);
    return true;
  }

  public unmount(entityId: ID): void {
    const actor = this.actors.get(entityId);
    if (!actor) return;
    this.actors.delete(entityId);
    if (((actor.isPlayingDeath() && !actor.isDeathFinished()) || actor.awaitsDeath()) && this.visible) {
      this.dying.add(actor);
      return;
    }
    actor.dispose();
  }

  public triggerCombat(
    entityId: ID,
    options: BeastFall & { defeated: boolean; fallsAt?: Promise<void>; struck?: boolean },
  ): boolean {
    const actor = this.actors.get(entityId);
    if (!actor) return false;
    if (options.defeated) {
      actor.fallAt(options.fallsAt ?? null, options);
      return true;
    }
    const survived = options.struck && actor.hasAction("hit") ? "hit" : "attack";
    actor.playAction(survived, { targetPosition: options.targetPosition, returnToIdle: true, forceRestart: true });
    return true;
  }

  public forEachMountedEntityId(callback: (entityId: ID) => void): void {
    for (const entityId of this.actors.keys()) callback(entityId);
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.group.visible = visible;
    if (!visible) for (const actor of [...this.actors.values(), ...this.dying]) actor.abandonFight();
    this.effects.setVisible(visible);
    if (!visible) this.clearDying();
  }

  public setShadowsEnabled(enabled: boolean): void {
    this.shadowsEnabled = enabled;
    for (const actor of this.actors.values()) actor.setCastShadow(enabled);
    for (const actor of this.dying) actor.setCastShadow(enabled);
  }

  public update(deltaSeconds: number, visibility?: AnimationVisibilityContext, animationsPaused = false): void {
    if (this.disposed || animationsPaused || !this.visible) return;
    if (this.actors.size === 0 && this.dying.size === 0) return;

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
    for (const actor of this.dying) {
      actor.update(deltaSeconds, this.effects, false);
      if (actor.isDeathFinished()) {
        actor.dispose();
        this.dying.delete(actor);
      }
    }
    this.effects.update(deltaSeconds);
  }

  public clear(): void {
    for (const actor of this.actors.values()) actor.dispose();
    this.actors.clear();
    this.clearDying();
    this.effects.clear();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    this.effects.dispose();
    for (const template of this.templates.values()) disposeRiggedTemplate(template.scene);
    this.templates.clear();
    this.templatePromises.clear();
    this.group.removeFromParent();
  }

  private async compileTemplateLayers(gltf: GLTF): Promise<void> {
    if (!this.compilePipelines) return;
    await this.compilePipelines(gltf.scene, this.scene);
    const originals = new Map<Mesh, Material | Material[]>();
    gltf.scene.traverse((node) => {
      if (node instanceof Mesh) originals.set(node, node.material);
    });
    if (originals.size === 0) return;
    const layerMaps = ([1, 2, 3] as const).map((depth) => resolveLayerMaterials(gltf, depth));
    try {
      for (const layer of layerMaps) {
        if (!layer || layer.size === 0) continue;
        for (const [mesh, original] of originals) {
          mesh.material = Array.isArray(original)
            ? original.map((material) => layer.get(material) ?? material)
            : (layer.get(original) ?? original);
        }
        await this.compilePipelines(gltf.scene, this.scene);
      }
    } finally {
      for (const [mesh, material] of originals) mesh.material = material;
    }
  }

  private async ensureEffectsCompiled(): Promise<void> {
    if (this.effectsCompiled) return;
    this.effectsCompiled = true;
    await this.effects.compile(this.compilePipelines);
  }

  private clearDying(): void {
    for (const actor of this.dying) actor.dispose();
    this.dying.clear();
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

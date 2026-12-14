import { type TroopTier, TroopType } from "@bibliothecadao/types";
import type { Euler, Scene, Vector3 } from "three";
import type { PipelineCompiler } from "../../pipeline-compiler";
import { armyGroundSpeed } from "../../constants/army-constants";
import {
  createTroopTriumphEffect,
  disposeTroopTriumphEffect,
  stepTroopTriumphEffect,
  type TroopTriumphEffect,
} from "../../effects/triumph-troop-vfx";
import { FALL_SHOWN_WITHIN_SECONDS, type Fighter } from "../../combat/fight-choreography";
import { clipTroopFighter } from "../../combat/fighters";
import { worldYawBetween } from "../../utils/unit-facing";
import { ClipTroopActor, loadClipTroopTemplate, type ClipTroopTemplate } from "./clip-troop-actor";
import { CLIP_TROOP_MODELS, TROOP_ARMOUR_TINTS, TROOP_CLIPS, type ClipTroopModel } from "./clip-troop-models";
import { loadTroopShieldEmblem, troopShieldEmblemKey, type TroopShieldEmblem } from "./troop-heraldry";

export type ClipTroopMotion = (typeof TROOP_CLIPS)["rest" | "run"];

export interface ClipTroopArmyPresentation {
  entityId: number;
  category: TroopType;
  tier: TroopTier;
  motion: ClipTroopMotion;
  groundSpeed: number;
  position: Vector3;
  rotation?: Euler;
  color: string;
  shieldEmblem?: TroopShieldEmblem;
}

interface TemplateNeed {
  template?: ClipTroopTemplate;
  loading?: Promise<void>;
  failed: boolean;
}

interface ArmyActorRecord {
  actor: ClipTroopActor;
  category: TroopType;
  color?: string;
  shieldEmblemKey: string;
  combatYaw?: number;
  triumph?: TroopTriumphEffect;
  fate: "standing" | "falls in its fight" | "falling";
}

interface AwaitedFall {
  record: ArmyActorRecord;
  waitedSeconds: number;
}

interface FallenTroop {
  actor: ClipTroopActor;
  lyingSeconds: number;
}

type LoadEmblem = (emblem: TroopShieldEmblem) => Promise<CanvasImageSource | undefined>;
type LoadTemplate = (model: ClipTroopModel) => Promise<ClipTroopTemplate>;

const FALLEN_LINGER_SECONDS = 1.5;

const MAX_ACTOR_CREATIONS_PER_SYNC = 4;

export const resolveClipTroopModel = (category: TroopType, isNaval: boolean): ClipTroopModel | undefined =>
  isNaval ? undefined : CLIP_TROOP_MODELS[category];

export const armyGroundSpeedOf = (category: TroopType, isNaval: boolean): number =>
  armyGroundSpeed(resolveClipTroopModel(category, isNaval)?.runStride);

export interface ClipTroopArmyLayerOptions {
  loadTemplate?: LoadTemplate;
  loadEmblem?: LoadEmblem;
}

export class ClipTroopArmyLayer {
  private readonly actors = new Map<number, ArmyActorRecord>();
  private readonly fallen = new Set<FallenTroop>();
  private readonly awaitingFall = new Map<number, AwaitedFall>();
  private readonly templates = new Map<TroopType, TemplateNeed>();
  private readonly desiredEntityIds = new Set<number>();
  private readonly loadTemplate: LoadTemplate;
  private readonly loadEmblem: LoadEmblem;
  private shadowsEnabled = false;
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    private readonly compilePipelines?: PipelineCompiler,
    options?: ClipTroopArmyLayerOptions,
  ) {
    this.loadTemplate = options?.loadTemplate ?? loadClipTroopTemplate;
    this.loadEmblem = options?.loadEmblem ?? loadTroopShieldEmblem;
  }

  async prewarmTemplates(categories: Iterable<TroopType> = Object.values(TroopType)): Promise<void> {
    if (this.disposed) return;
    for (const category of categories) {
      if (this.disposed) return;
      const need = this.ensureTemplateNeed(category);
      if (need.template || need.failed) continue;
      need.loading ??= this.loadTemplateInto(need, category);
      await need.loading;
    }
  }

  sync(presentations: readonly ClipTroopArmyPresentation[]): void {
    if (this.disposed) return;
    this.removeActorsNoLongerPresented(presentations);
    let remainingCreations = MAX_ACTOR_CREATIONS_PER_SYNC;
    presentations.forEach((presentation) => {
      let record = this.actors.get(presentation.entityId);
      if (!record && remainingCreations > 0) {
        record = this.createActor(presentation);
        if (record) remainingCreations -= 1;
      }
      if (!record || record.fate === "falling") return;
      applyPresentation(record, presentation);
      record.actor.tintArmour(TROOP_ARMOUR_TINTS[presentation.tier]);
      if (record.color !== presentation.color) this.dye(record, presentation.color);
      if (record.shieldEmblemKey !== troopShieldEmblemKey(presentation.shieldEmblem)) {
        this.emblazon(record, presentation.shieldEmblem);
      }
    });
  }

  update(deltaSeconds: number): void {
    this.actors.forEach((record) => {
      record.actor.update(deltaSeconds);
      if (record.triumph) this.updateTriumph(record, deltaSeconds);
    });
    this.fallen.forEach((troop) => this.layToRest(troop, deltaSeconds));
    this.awaitingFall.forEach((awaited, entityId) => {
      awaited.record.actor.update(deltaSeconds);
      awaited.waitedSeconds += deltaSeconds;
      if (awaited.waitedSeconds >= FALL_SHOWN_WITHIN_SECONDS) this.layDown(entityId, awaited.record);
    });
  }

  playTriumphOnTroops(entityIds: Iterable<number>, aspectColorHex: string): number {
    let lit = 0;
    for (const entityId of entityIds) {
      const record = this.actors.get(entityId);
      if (!record) continue;
      if (record.triumph) disposeTroopTriumphEffect(record.triumph);
      record.triumph = createTroopTriumphEffect(record.actor.object, record.color ?? aspectColorHex, aspectColorHex);
      lit += 1;
    }
    return lit;
  }

  fighter(entityId: number, foe: Readonly<Vector3>, fallsInFight: boolean): Fighter | undefined {
    const record = this.actors.get(entityId);
    if (!record) return undefined;
    const { position, rotation } = record.actor.object;
    record.combatYaw = worldYawBetween(position, foe, rotation.y);
    rotation.set(0, record.combatYaw, 0);
    if (fallsInFight) record.fate = "falls in its fight";
    const fighter = clipTroopFighter(record.actor, record.category, foe);
    return {
      ...fighter,
      fall: (rate) => {
        fighter.fall(rate);
        record.fate = "falling";
        const awaited = this.awaitingFall.get(entityId);
        if (awaited?.record !== record) return;
        this.awaitingFall.delete(entityId);
        this.layDown(entityId, record, false);
      },
    };
  }

  fall(entityId: number): void {
    const record = this.actors.get(entityId);
    if (!record) return;
    this.actors.delete(entityId);
    if (record.fate === "falls in its fight") this.awaitingFall.set(entityId, { record, waitedSeconds: 0 });
    else this.layDown(entityId, record, record.fate === "standing");
  }

  clearFallen(): void {
    this.actors.forEach((record, entityId) => {
      if (record.fate === "standing") return;
      if (record.triumph) disposeTroopTriumphEffect(record.triumph);
      record.actor.dispose();
      this.actors.delete(entityId);
    });
    this.awaitingFall.forEach(({ record }) => record.actor.dispose());
    this.awaitingFall.clear();
    this.fallen.forEach(({ actor }) => actor.dispose());
    this.fallen.clear();
  }

  hasActor(entityId: number): boolean {
    return this.actors.has(entityId);
  }

  get actorCount(): number {
    return this.actors.size;
  }

  setShadowsEnabled(enabled: boolean): void {
    if (this.shadowsEnabled === enabled) return;
    this.shadowsEnabled = enabled;
    this.actors.forEach(({ actor }) => actor.setCastShadow(enabled));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.actors.forEach((record) => {
      if (record.triumph) disposeTroopTriumphEffect(record.triumph);
      record.actor.dispose();
    });
    this.actors.clear();
    this.awaitingFall.forEach(({ record }) => record.actor.dispose());
    this.awaitingFall.clear();
    this.fallen.forEach(({ actor }) => actor.dispose());
    this.fallen.clear();
    this.templates.forEach(({ template }) => template?.dispose());
    this.templates.clear();
  }

  private removeActorsNoLongerPresented(presentations: readonly ClipTroopArmyPresentation[]): void {
    this.desiredEntityIds.clear();
    presentations.forEach(({ entityId }) => this.desiredEntityIds.add(entityId));
    this.actors.forEach((record, entityId) => {
      const presented = this.desiredEntityIds.has(entityId);
      if (presented) return;
      if (record.fate === "falling") return this.fall(entityId);
      if (record.triumph) disposeTroopTriumphEffect(record.triumph);
      record.actor.dispose();
      this.actors.delete(entityId);
    });
  }

  private createActor(presentation: ClipTroopArmyPresentation): ArmyActorRecord | undefined {
    const template = this.readyTemplate(presentation.category);
    if (!template) return undefined;
    const actor = new ClipTroopActor(template);
    actor.object.name = `clip-troop-army:${presentation.entityId}`;
    actor.setCastShadow(this.shadowsEnabled);
    actor.emblazon(null);
    this.scene.add(actor.object);
    const record: ArmyActorRecord = {
      actor,
      category: presentation.category,
      shieldEmblemKey: "",
      fate: "standing",
    };
    this.actors.set(presentation.entityId, record);
    return record;
  }

  private dye(record: ArmyActorRecord, color: string): void {
    record.color = color;
    if (record.triumph) record.triumph.baseColor.set(color);
    else record.actor.dye(color);
  }

  private updateTriumph(record: ArmyActorRecord, deltaSeconds: number): void {
    const effect = record.triumph;
    if (!effect) return;
    const { done, tint } = stepTroopTriumphEffect(effect, deltaSeconds);
    if (done) {
      disposeTroopTriumphEffect(effect);
      record.triumph = undefined;
      if (record.color) record.actor.dye(record.color);
      return;
    }
    record.actor.dye(tint);
  }

  private layDown(entityId: number, record: ArmyActorRecord, startsFalling = true): void {
    this.awaitingFall.delete(entityId);
    if (record.triumph) {
      disposeTroopTriumphEffect(record.triumph);
      record.triumph = undefined;
    }
    if (startsFalling) record.actor.fall();
    record.fate = "falling";
    if (this.actors.get(entityId) === record) return;
    this.fallen.add({ actor: record.actor, lyingSeconds: 0 });
  }

  private layToRest(troop: FallenTroop, deltaSeconds: number): void {
    troop.actor.update(deltaSeconds);
    if (!troop.actor.hasFallen) return;
    troop.lyingSeconds += deltaSeconds;
    if (troop.lyingSeconds < FALLEN_LINGER_SECONDS) return;
    troop.actor.dispose();
    this.fallen.delete(troop);
  }

  private emblazon(record: ArmyActorRecord, shieldEmblem: TroopShieldEmblem | undefined): void {
    const emblemKey = troopShieldEmblemKey(shieldEmblem);
    record.shieldEmblemKey = emblemKey;
    if (!shieldEmblem) return record.actor.emblazon(null);
    void this.loadEmblem(shieldEmblem)
      .then((emblem) => {
        if (this.disposed || record.shieldEmblemKey !== emblemKey || !record.actor.object.parent) return;
        record.actor.emblazon(emblem ?? null);
      })
      .catch((error: unknown) => {
        console.error(`[ClipTroopArmyLayer] Failed to load the shield emblem ${emblemKey}`, error);
      });
  }

  private ensureTemplateNeed(category: TroopType): TemplateNeed {
    let need = this.templates.get(category);
    if (!need) {
      need = { failed: false };
      this.templates.set(category, need);
    }
    return need;
  }

  private readyTemplate(category: TroopType): ClipTroopTemplate | undefined {
    const need = this.ensureTemplateNeed(category);
    if (!need.template && !need.loading && !need.failed) need.loading = this.loadTemplateInto(need, category);
    return need.template;
  }

  private loadTemplateInto(need: TemplateNeed, category: TroopType): Promise<void> {
    return this.loadTemplate(CLIP_TROOP_MODELS[category])
      .then(async (template) => {
        if (this.disposed) {
          template.dispose();
          return;
        }
        await this.compilePipelines?.(template.scene, this.scene);
        if (this.disposed) template.dispose();
        else need.template = template;
      })
      .catch((error: unknown) => {
        need.failed = true;
        console.error(`[ClipTroopArmyLayer] Failed to load the ${category} troop model`, error);
      })
      .finally(() => {
        need.loading = undefined;
      });
  }
}

function applyPresentation(record: ArmyActorRecord, presentation: ClipTroopArmyPresentation): void {
  const { actor } = record;
  actor.object.position.copy(presentation.position);
  if (!actor.isLocomoting) {
    if (record.combatYaw !== undefined) actor.object.rotation.set(0, record.combatYaw, 0);
    return;
  }
  if (presentation.motion !== "idle") record.combatYaw = undefined;
  if (record.combatYaw !== undefined) actor.object.rotation.set(0, record.combatYaw, 0);
  else if (presentation.rotation) actor.object.rotation.copy(presentation.rotation);
  else actor.object.rotation.set(0, 0, 0);
  actor.play(presentation.motion);
  actor.setPlaybackRate(strideRate(record.category, presentation));
}

function strideRate(category: TroopType, { motion, groundSpeed }: ClipTroopArmyPresentation): number {
  const strideSpeed = motion === TROOP_CLIPS.run ? CLIP_TROOP_MODELS[category].runStride : undefined;
  return strideSpeed && groundSpeed ? groundSpeed / strideSpeed : 1;
}

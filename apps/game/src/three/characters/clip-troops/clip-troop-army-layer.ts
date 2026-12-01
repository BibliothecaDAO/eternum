import { TroopTier, TroopType } from "@bibliothecadao/types";
import type { Euler, Scene, Vector3 } from "three";
import type { PipelineCompiler } from "../../pipeline-compiler";
import { armyGroundSpeed } from "../../constants/army-constants";
import type { ArmyPace } from "../../types/army";
import {
  createTroopTriumphEffect,
  disposeTroopTriumphEffect,
  stepTroopTriumphEffect,
  type TroopTriumphEffect,
} from "../../effects/triumph-troop-vfx";
import { worldYawBetween } from "../../utils/unit-facing";
import { pickClipVariant } from "../clip-variants";
import { ClipTroopActor, loadClipTroopTemplate, type ClipTroopTemplate } from "./clip-troop-actor";
import { T1_CLIP_TROOP_MODELS, type ClipTroopModel } from "./clip-troop-models";
import { loadTroopShieldEmblem, troopShieldEmblemKey, type TroopShieldEmblem } from "./troop-heraldry";

export type ClipTroopMotion = "idle" | "walk" | "run";

export interface ClipTroopArmyPresentation {
  entityId: number;
  category: TroopType;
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
}

interface FallenTroop {
  actor: ClipTroopActor;
  lyingSeconds: number;
}

type LoadEmblem = (emblem: TroopShieldEmblem) => Promise<CanvasImageSource | undefined>;
type LoadTemplate = (model: ClipTroopModel) => Promise<ClipTroopTemplate>;

export interface CombatClips {
  blow: Promise<void>;
  played: Promise<void>;
}

const STRIKE_ACTION = "attack";
const BLOW_TAKEN_CLIP = "hit";
const FALLEN_LINGER_SECONDS = 1.5;

const MAX_ACTOR_CREATIONS_PER_SYNC = 4;

export function resolveClipTroopModel(
  category: TroopType,
  tier: TroopTier,
  isNaval: boolean,
): ClipTroopModel | undefined {
  return !isNaval && tier === TroopTier.T1 ? T1_CLIP_TROOP_MODELS[category] : undefined;
}

export const armyGroundSpeedOf = (category: TroopType, tier: TroopTier, isNaval: boolean, pace: ArmyPace): number =>
  armyGroundSpeed(pace, resolveClipTroopModel(category, tier, isNaval)?.strideSpeeds);

export interface ClipTroopArmyLayerOptions {
  loadTemplate?: LoadTemplate;
  loadEmblem?: LoadEmblem;
  random?: () => number;
}

export class ClipTroopArmyLayer {
  private readonly actors = new Map<number, ArmyActorRecord>();
  private readonly fallen = new Set<FallenTroop>();
  private readonly templates = new Map<TroopType, TemplateNeed>();
  private readonly desiredEntityIds = new Set<number>();
  private readonly loadTemplate: LoadTemplate;
  private readonly loadEmblem: LoadEmblem;
  private readonly random: () => number;
  private shadowsEnabled = false;
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    private readonly compilePipelines?: PipelineCompiler,
    options?: ClipTroopArmyLayerOptions,
  ) {
    this.loadTemplate = options?.loadTemplate ?? loadClipTroopTemplate;
    this.loadEmblem = options?.loadEmblem ?? loadTroopShieldEmblem;
    this.random = options?.random ?? Math.random;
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
      if (!record) return;
      applyPresentation(record, presentation);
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

  fight(
    attackerId: number,
    defenderId: number,
    origin: Vector3,
    target: Vector3,
    landing?: Promise<void>,
  ): CombatClips {
    let landHit = () => {};
    const hit = new Promise<void>((landed) => (landHit = landed));
    const struck = this.strike(attackerId, target, landHit);
    const blow = landing ?? hit;
    const blown = blow.then(() => this.takeBlow(defenderId, origin));
    return { blow, played: Promise.all([struck, blown]).then(() => undefined) };
  }

  strike(entityId: number, target: Vector3, onHit?: () => void): Promise<void> {
    const record = this.actors.get(entityId);
    if (!record) {
      onHit?.();
      return Promise.resolve();
    }
    const { position, rotation } = record.actor.object;
    record.combatYaw = worldYawBetween(position, target, rotation.y);
    rotation.set(0, record.combatYaw, 0);
    return record.actor.playOnce(
      pickClipVariant(record.actor.clipNames, STRIKE_ACTION, this.random) ?? STRIKE_ACTION,
      onHit,
    );
  }

  takeBlow(entityId: number, attacker?: Vector3): Promise<void> {
    const record = this.actors.get(entityId);
    if (!record) return Promise.resolve();
    if (attacker) {
      const { position, rotation } = record.actor.object;
      record.combatYaw = worldYawBetween(position, attacker, rotation.y);
      rotation.set(0, record.combatYaw, 0);
    }
    return record.actor.playOnce(BLOW_TAKEN_CLIP);
  }

  fall(entityId: number): void {
    const record = this.actors.get(entityId);
    if (!record) return;
    if (record.triumph) {
      disposeTroopTriumphEffect(record.triumph);
      record.triumph = undefined;
    }
    this.actors.delete(entityId);
    record.actor.fall();
    this.fallen.add({ actor: record.actor, lyingSeconds: 0 });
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
    const record: ArmyActorRecord = { actor, category: presentation.category, shieldEmblemKey: "" };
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
    return this.loadTemplate(T1_CLIP_TROOP_MODELS[category])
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
  const strideSpeed = motion === "idle" ? undefined : T1_CLIP_TROOP_MODELS[category].strideSpeeds?.[motion];
  return strideSpeed && groundSpeed ? groundSpeed / strideSpeed : 1;
}

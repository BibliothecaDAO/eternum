import { type TroopSkin, type TroopTier, TroopType } from "@bibliothecadao/types";
import { Vector3, type Euler, type Scene } from "three";
import type { PipelineCompiler } from "../../pipeline-compiler";
import { armyGroundSpeed } from "../../constants/army-constants";
import { FALL_SHOWN_WITHIN_SECONDS, type Fighter } from "../../combat/fight-choreography";
import { clipTroopFighter } from "../../combat/fighters";
import { TURN_SECONDS } from "../../combat/walk-up";
import { worldYawBetween } from "../../utils/unit-facing";
import { castShadows, ClipTroopActor, loadClipTroopTemplate, type ClipTroopTemplate } from "./clip-troop-actor";
import { CLIP_TROOP_MODELS, TROOP_ARMOUR_TINTS, TROOP_CLIPS, type ClipTroopModel } from "./clip-troop-models";
import { dressTroopInSkin } from "./clip-troop-skin";
import { loadTroopShieldEmblem, troopShieldEmblemKey, type TroopShieldEmblem } from "./troop-heraldry";

export type ClipTroopMotion = (typeof TROOP_CLIPS)["rest" | "run"];

export interface ClipTroopArmyPresentation {
  entityId: number;
  category: TroopType;
  tier: TroopTier;
  skin?: TroopSkin;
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
}

interface ArmyActorRecord {
  actor: ClipTroopActor;
  template: ClipTroopTemplate;
  category: TroopType;
  color?: string;
  shieldEmblemKey: string;
  combatYaw?: number;
  fights: number;
  holdsItsPlace: boolean;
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
type DressTemplate = (troop: ClipTroopTemplate, skin: TroopSkin) => Promise<ClipTroopTemplate>;

const FALLEN_LINGER_SECONDS = 1.5;

const MAX_ACTOR_CREATIONS_PER_SYNC = 4;

export const resolveClipTroopModel = (category: TroopType, isNaval: boolean): ClipTroopModel | undefined =>
  isNaval ? undefined : CLIP_TROOP_MODELS[category];

export const armyGroundSpeedOf = (category: TroopType, isNaval: boolean): number =>
  armyGroundSpeed(resolveClipTroopModel(category, isNaval)?.runStride);

export interface ClipTroopArmyLayerOptions {
  loadTemplate?: LoadTemplate;
  dressTemplate?: DressTemplate;
  loadEmblem?: LoadEmblem;
}

export class ClipTroopArmyLayer {
  private readonly actors = new Map<number, ArmyActorRecord>();
  private readonly fallen = new Set<FallenTroop>();
  private readonly awaitingFall = new Map<number, AwaitedFall>();
  private readonly templates = new Map<string, TemplateNeed>();
  private readonly desiredEntityIds = new Set<number>();
  private readonly samples = new Map<ClipTroopTemplate, ClipTroopActor>();
  private readonly loadTemplate: LoadTemplate;
  private readonly dressTemplate: DressTemplate;
  private readonly loadEmblem: LoadEmblem;
  private shadowsEnabled = false;
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    private readonly compilePipelines?: PipelineCompiler,
    options?: ClipTroopArmyLayerOptions,
  ) {
    this.loadTemplate = options?.loadTemplate ?? loadClipTroopTemplate;
    this.dressTemplate = options?.dressTemplate ?? dressTroopInSkin;
    this.loadEmblem = options?.loadEmblem ?? loadTroopShieldEmblem;
  }

  async prewarmTemplates(categories: Iterable<TroopType> = Object.values(TroopType)): Promise<void> {
    if (this.disposed) return;
    for (const category of categories) {
      if (this.disposed) return;
      await this.templateNeed(category).loading;
    }
  }

  showSamples(position: Vector3): void {
    this.templates.forEach(({ template }) => {
      if (!template) return;
      const sample = this.samples.get(template) ?? new ClipTroopActor(template);
      this.samples.set(template, sample);
      sample.setCastShadow(this.shadowsEnabled);
      sample.object.position.copy(position);
      sample.object.visible = true;
      this.scene.add(sample.object);
    });
  }

  hideSamples(): void {
    this.samples.forEach(({ object }) => (object.visible = false));
  }

  sync(presentations: readonly ClipTroopArmyPresentation[]): void {
    if (this.disposed) return;
    this.removeActorsNoLongerPresented(presentations);
    let remainingCreations = MAX_ACTOR_CREATIONS_PER_SYNC;
    presentations.forEach((presentation) => {
      let record = this.actors.get(presentation.entityId);
      const template = remainingCreations > 0 ? this.templateToWear(presentation, record) : undefined;
      if (template) {
        record?.actor.dispose();
        record = this.createActor(presentation, template);
        remainingCreations -= 1;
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
    this.actors.forEach(({ actor }) => actor.update(deltaSeconds));
    this.fallen.forEach((troop) => this.layToRest(troop, deltaSeconds));
    this.awaitingFall.forEach((awaited, entityId) => {
      awaited.record.actor.update(deltaSeconds);
      awaited.waitedSeconds += deltaSeconds;
      if (awaited.waitedSeconds >= FALL_SHOWN_WITHIN_SECONDS) this.layDown(entityId, awaited.record);
    });
  }

  fighter(entityId: number, foe: Readonly<Vector3>, fallsInFight: boolean): Fighter | undefined {
    const record = this.actors.get(entityId);
    if (!record) return undefined;
    if (fallsInFight) record.fate = "falls in its fight";
    record.fights += 1;
    const { category, template, actor } = record;
    const faces = () => {
      record.holdsItsPlace = true;
      turnToFoe(record, foe);
    };
    const fighter = clipTroopFighter(actor, { category, walksUp: template.model.walksUp, faces }, foe);
    return {
      ...fighter,
      walkHome: (walk) => {
        record.holdsItsPlace = false;
        fighter.walkHome(walk);
      },
      fightOver: () => {
        record.fights -= 1;
        record.holdsItsPlace = false;
      },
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

  armiesHeldByFights(): Set<number> {
    return new Set([...this.actors].flatMap(([entityId, { holdsItsPlace }]) => (holdsItsPlace ? [entityId] : [])));
  }

  stepsFromRest(): Map<number, Vector3> {
    const steps = new Map<number, Vector3>();
    this.actors.forEach(({ actor: { motion, object } }, entityId) => {
      if (motion.forward === 0) return;
      const yaw = object.rotation.y;
      steps.set(entityId, new Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(motion.forward));
    });
    return steps;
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

  drawnPaints(): Record<number, string | null> {
    return Object.fromEntries([...this.actors].map(([entityId, { template }]) => [entityId, template.paint ?? null]));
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
    this.actors.forEach(({ actor }) => actor.dispose());
    this.actors.clear();
    this.awaitingFall.forEach(({ record }) => record.actor.dispose());
    this.awaitingFall.clear();
    this.fallen.forEach(({ actor }) => actor.dispose());
    this.fallen.clear();
    this.samples.forEach((sample) => sample.dispose());
    this.samples.clear();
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
      record.actor.dispose();
      this.actors.delete(entityId);
    });
  }

  private templateToWear(
    { category, skin }: ClipTroopArmyPresentation,
    record: ArmyActorRecord | undefined,
  ): ClipTroopTemplate | undefined {
    const ready = (skin && this.templateNeed(category, skin).template) ?? this.templateNeed(category).template;
    if (!record) return ready;
    return ready !== record.template && canChangeClothes(record) ? ready : undefined;
  }

  private createActor(presentation: ClipTroopArmyPresentation, template: ClipTroopTemplate): ArmyActorRecord {
    const actor = new ClipTroopActor(template);
    actor.object.name = `clip-troop-army:${presentation.entityId}`;
    actor.setCastShadow(this.shadowsEnabled);
    actor.emblazon(null);
    this.scene.add(actor.object);
    const record: ArmyActorRecord = {
      actor,
      template,
      category: presentation.category,
      shieldEmblemKey: "",
      fights: 0,
      holdsItsPlace: false,
      fate: "standing",
    };
    this.actors.set(presentation.entityId, record);
    return record;
  }

  private dye(record: ArmyActorRecord, color: string): void {
    record.color = color;
    record.actor.dye(color);
  }

  private layDown(entityId: number, record: ArmyActorRecord, startsFalling = true): void {
    this.awaitingFall.delete(entityId);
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

  private templateNeed(category: TroopType, skin?: TroopSkin): TemplateNeed {
    const look = skin?.paint ?? category;
    const known = this.templates.get(look);
    if (known) return known;
    const need: TemplateNeed = {};
    this.templates.set(look, need);
    const loading = skin ? this.loadDressed(category, skin) : this.loadTemplate(CLIP_TROOP_MODELS[category]);
    need.loading = this.loadTemplateInto(need, look, loading);
    return need;
  }

  private async loadDressed(category: TroopType, skin: TroopSkin): Promise<ClipTroopTemplate> {
    const plain = this.templateNeed(category);
    await plain.loading;
    if (!plain.template) throw new Error(`The ${category} has no model to wear ${skin.paint}`);
    return this.dressTemplate(plain.template, skin);
  }

  private loadTemplateInto(need: TemplateNeed, look: string, loading: Promise<ClipTroopTemplate>): Promise<void> {
    return loading
      .then(async (template) => {
        if (this.disposed) {
          template.dispose();
          return;
        }
        castShadows(template.scene, this.shadowsEnabled);
        await this.compilePipelines?.(template.scene, this.scene);
        if (this.disposed) template.dispose();
        else need.template = template;
      })
      .catch((error: unknown) => {
        console.error(`[ClipTroopArmyLayer] Failed to load the ${look} troop model`, error);
      })
      .finally(() => {
        need.loading = undefined;
      });
  }
}

const canChangeClothes = ({ actor, combatYaw, fate, fights }: ArmyActorRecord): boolean =>
  fights === 0 && fate === "standing" && combatYaw === undefined && actor.isLocomoting;

function turnToFoe(record: ArmyActorRecord, foe: Readonly<Vector3>): void {
  const { motion, object } = record.actor;
  const before = object.rotation.y;
  record.combatYaw = worldYawBetween(object.position, foe, before);
  object.rotation.set(0, record.combatYaw, 0);
  motion.turnFrom(before - record.combatYaw, TURN_SECONDS);
}

function applyPresentation(record: ArmyActorRecord, presentation: ClipTroopArmyPresentation): void {
  const { actor } = record;
  actor.object.position.copy(presentation.position);
  const motion = record.holdsItsPlace ? TROOP_CLIPS.rest : presentation.motion;
  if (motion !== TROOP_CLIPS.rest && record.combatYaw !== undefined) actor.leaveFight();
  if (!actor.isLocomoting) {
    if (record.combatYaw !== undefined) actor.object.rotation.set(0, record.combatYaw, 0);
    return;
  }
  if (motion !== TROOP_CLIPS.rest) record.combatYaw = undefined;
  if (record.combatYaw !== undefined) actor.object.rotation.set(0, record.combatYaw, 0);
  else if (presentation.rotation) actor.object.rotation.copy(presentation.rotation);
  else actor.object.rotation.set(0, 0, 0);
  actor.play(motion);
  actor.setPlaybackRate(strideRate(record.category, { ...presentation, motion }));
}

function strideRate(category: TroopType, { motion, groundSpeed }: ClipTroopArmyPresentation): number {
  const strideSpeed = motion === TROOP_CLIPS.run ? CLIP_TROOP_MODELS[category].runStride : undefined;
  return strideSpeed && groundSpeed ? groundSpeed / strideSpeed : 1;
}

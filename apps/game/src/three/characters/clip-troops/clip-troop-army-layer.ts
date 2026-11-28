import { TroopTier, TroopType } from "@bibliothecadao/types";
import type { Euler, Object3D, Vector3 } from "three";
import { loadOrderEmblem } from "../../structures/settlement-appearance";
import { ClipTroopActor, loadClipTroopTemplate, type ClipTroopTemplate } from "./clip-troop-actor";
import { T1_CLIP_TROOP_MODELS, type ClipTroopModel } from "./clip-troop-models";

/** What an army is doing on the map, as far as its troop's clip goes. */
export type ClipTroopMotion = "idle" | "walk" | "run";

export interface ClipTroopArmyPresentation {
  entityId: number;
  category: TroopType;
  motion: ClipTroopMotion;
  position: Vector3;
  rotation?: Euler;
  /** The owner's colour, as the map draws their things; the troop's cloth is dyed it. */
  color: string;
  /** The order of the realm the army comes from; its emblem is drawn on the troop's shield. */
  realmOrder?: number;
}

interface TemplateNeed {
  template?: ClipTroopTemplate;
  loading?: Promise<void>;
  failed: boolean;
}

interface ArmyActorRecord {
  actor: ClipTroopActor;
  category: TroopType;
  /** The colour the troop's cloth is dyed. */
  color?: string;
  /** The order whose emblem the shield shows, or is about to show once its artwork is loaded. */
  realmOrder?: number;
  /** The way the troop faces while it strikes, whatever way its army last walked. */
  strikeYaw?: number;
}

/** A troop that died: it lies where it fell for a moment, then is taken off the map. */
interface FallenTroop {
  actor: ClipTroopActor;
  lyingSeconds: number;
}

type LoadEmblem = (orderId: number) => Promise<CanvasImageSource | undefined>;
type LoadTemplate = (model: ClipTroopModel) => Promise<ClipTroopTemplate>;

/** The troop files face +Z; an army on the map faces the other way along the same axis. */
const FILE_TO_MAP_YAW = Math.PI;

/** The clips a fight plays: the attacker's blow and the defender's flinch. */
const STRIKE_CLIP = "attack";
const BLOW_TAKEN_CLIP = "hit";
/** How long a dead troop lies on the map once its death is played out. */
const FALLEN_LINGER_SECONDS = 1.5;

/** Decoding and cloning a troop is spread over frames, so a full screen of armies does not stall one frame. */
const MAX_ACTOR_CREATIONS_PER_SYNC = 4;

/** The model a land army of this troop is drawn from when it plays its own clips, if it has one. */
export function resolveClipTroopModel(
  category: TroopType,
  tier: TroopTier,
  isNaval: boolean,
): ClipTroopModel | undefined {
  return !isNaval && tier === TroopTier.T1 ? T1_CLIP_TROOP_MODELS[category] : undefined;
}

/**
 * Draws visible armies as rigged troops playing their own clips. The army model keeps the authoritative movement and
 * slot; this layer mirrors its transform and turns its motion into a clip.
 */
export class ClipTroopArmyLayer {
  private readonly actors = new Map<number, ArmyActorRecord>();
  private readonly fallen = new Set<FallenTroop>();
  private readonly templates = new Map<TroopType, TemplateNeed>();
  private readonly desiredEntityIds = new Set<number>();
  private shadowsEnabled = false;
  private disposed = false;

  constructor(
    private readonly scene: Object3D,
    private readonly loadTemplate: LoadTemplate = loadClipTroopTemplate,
    private readonly loadEmblem: LoadEmblem = loadOrderEmblem,
  ) {}

  /** Makes the drawn troops match these armies: new ones appear as their model is ready, gone ones are removed. */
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
      if (record.realmOrder !== presentation.realmOrder) this.emblazon(record, presentation.realmOrder);
    });
  }

  update(deltaSeconds: number): void {
    this.actors.forEach(({ actor }) => actor.update(deltaSeconds));
    this.fallen.forEach((troop) => this.layToRest(troop, deltaSeconds));
  }

  /** The army attacks: its troop turns to its target and strikes. */
  strike(entityId: number, target: Vector3): void {
    const record = this.actors.get(entityId);
    if (!record) return;
    const { position } = record.actor.object;
    record.strikeYaw = Math.atan2(target.x - position.x, target.z - position.z);
    record.actor.object.rotation.set(0, record.strikeYaw, 0);
    record.actor.play(STRIKE_CLIP);
  }

  /** The army is attacked: its troop flinches under the blow. */
  takeBlow(entityId: number): void {
    this.actors.get(entityId)?.actor.play(BLOW_TAKEN_CLIP);
  }

  /** The army is destroyed: its troop dies where it stands and is taken away a moment later. */
  fall(entityId: number): void {
    const record = this.actors.get(entityId);
    if (!record) return;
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
    this.actors.forEach(({ actor }) => actor.dispose());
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
    // A shield stays bare until its army's emblem is known and loaded.
    actor.emblazon(null);
    this.scene.add(actor.object);
    const record: ArmyActorRecord = { actor, category: presentation.category };
    this.actors.set(presentation.entityId, record);
    return record;
  }

  private dye(record: ArmyActorRecord, color: string): void {
    record.color = color;
    record.actor.dye(color);
  }

  private layToRest(troop: FallenTroop, deltaSeconds: number): void {
    troop.actor.update(deltaSeconds);
    if (!troop.actor.hasFallen) return;
    troop.lyingSeconds += deltaSeconds;
    if (troop.lyingSeconds < FALLEN_LINGER_SECONDS) return;
    troop.actor.dispose();
    this.fallen.delete(troop);
  }

  /** Draws the order's emblem on the troop's shield, or bares the shield of an army with no known order. */
  private emblazon(record: ArmyActorRecord, realmOrder: number | undefined): void {
    record.realmOrder = realmOrder;
    if (realmOrder === undefined) return record.actor.emblazon(null);
    void this.loadEmblem(realmOrder)
      .then((emblem) => {
        // The army may have gone, or changed realm, while the artwork loaded.
        if (this.disposed || record.realmOrder !== realmOrder || !record.actor.object.parent) return;
        record.actor.emblazon(emblem ?? null);
      })
      .catch((error: unknown) => {
        console.error(`[ClipTroopArmyLayer] Failed to load the emblem of order ${realmOrder}`, error);
      });
  }

  /** The troop's decoded model, or nothing while it loads; a failed load is not retried until the layer is rebuilt. */
  private readyTemplate(category: TroopType): ClipTroopTemplate | undefined {
    let need = this.templates.get(category);
    if (!need) {
      need = { failed: false };
      this.templates.set(category, need);
    }
    if (!need.template && !need.loading && !need.failed) need.loading = this.loadTemplateInto(need, category);
    return need.template;
  }

  private loadTemplateInto(need: TemplateNeed, category: TroopType): Promise<void> {
    return this.loadTemplate(T1_CLIP_TROOP_MODELS[category])
      .then((template) => {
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
  // A blow or a flinch is played to its end: the army's motion neither cuts it short nor turns the troop away.
  if (!actor.isLocomoting) {
    if (record.strikeYaw !== undefined) actor.object.rotation.set(0, record.strikeYaw, 0);
    return;
  }
  record.strikeYaw = undefined;
  if (presentation.rotation) actor.object.rotation.copy(presentation.rotation);
  else actor.object.rotation.set(0, 0, 0);
  actor.object.rotation.y += FILE_TO_MAP_YAW;
  actor.play(presentation.motion);
}

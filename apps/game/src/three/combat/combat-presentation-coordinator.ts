import { type ID, TroopTier, TroopType } from "@bibliothecadao/types";
import { Color, Scene, Vector3 } from "three";

import { ArrowProjectileSystem } from "../projectiles/arrow-projectile-system";
import { MeleeImpactSystem } from "./melee-impact-system";
import { safeInteger } from "@bibliothecadao/eternum/game-client";

export interface CombatPresentation {
  attackerId: ID;
  defenderId: ID;
  origin: Readonly<Vector3>;
  target: Readonly<Vector3>;
  tier: TroopTier;
  troopType: TroopType;
}

export interface CombatPresentationStats {
  arrows: ReturnType<ArrowProjectileSystem["getStats"]>;
  melee: ReturnType<MeleeImpactSystem["getStats"]>;
}

const WORLD_ARROW_CAPACITY = 512;

/**
 * Owns transient attack visuals for the world map. Combat results never flow
 * back through this class; Cairo/native store remains the only gameplay authority.
 */
export class CombatPresentationCoordinator {
  private readonly projectiles: ArrowProjectileSystem;
  private readonly meleeImpacts = new MeleeImpactSystem();
  private presentationSequence = 0;
  private disposed = false;
  private readonly landing = new Map<string, () => void>();

  public constructor(scene: Scene) {
    this.projectiles = new ArrowProjectileSystem({
      capacity: WORLD_ARROW_CAPACITY,
      fixedStep: 1 / 60,
      gravity: -6.5,
      maxSubsteps: 4,
      stickSeconds: 2.4,
      sweepRadius: 0.04,
      visualScale: 0.55,
    });
    scene.add(this.projectiles.group, this.meleeImpacts.group);
  }

  public replayIndexed(presentation: CombatPresentation, onLanded?: () => void): boolean {
    if (this.disposed || !supportsPresentation(presentation.troopType)) return false;
    const presentationId = `indexed:${++this.presentationSequence}`;
    this.spawnPresentation(presentation, presentationId);
    if (onLanded && presentation.troopType === TroopType.Archer) this.landing.set(presentationId, onLanded);
    else onLanded?.();
    return true;
  }

  /** The far zoom band shows no combat FX; the systems keep simulating so nothing desynchronises. */
  public setVisible(visible: boolean): void {
    this.projectiles.group.visible = visible;
    this.meleeImpacts.group.visible = visible;
  }

  public update(deltaSeconds: number): void {
    if (this.disposed) return;
    const elapsed = Number.isFinite(deltaSeconds) ? Math.min(Math.max(0, deltaSeconds), 0.1) : 0;
    this.projectiles.update(elapsed);
    this.meleeImpacts.update(elapsed);
    for (const [presentationId, landed] of this.landing) {
      if (this.projectiles.hasFlying(presentationId)) continue;
      this.landing.delete(presentationId);
      landed();
    }
  }

  private landAll(): void {
    const landed = [...this.landing.values()];
    this.landing.clear();
    for (const land of landed) land();
  }

  public getStats(): CombatPresentationStats {
    return { arrows: this.projectiles.getStats(), melee: this.meleeImpacts.getStats() };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.landAll();
    this.projectiles.dispose();
    this.meleeImpacts.dispose();
  }

  private spawnPresentation(presentation: CombatPresentation, presentationId: string): void {
    if (presentation.troopType === TroopType.Archer) {
      this.spawnRangedPresentation(presentation, presentationId);
      return;
    }
    const direction = new Vector3().copy(presentation.target).sub(presentation.origin);
    if (direction.lengthSq() < 1e-8) direction.set(0, 0, 1);
    else direction.normalize();
    this.meleeImpacts.spawn({ direction, target: presentation.target, tier: presentation.tier });
  }

  private spawnRangedPresentation(presentation: CombatPresentation, presentationId: string): void {
    const origin = new Vector3().copy(presentation.origin).addScaledVector(WORLD_UP, 0.72);
    const target = new Vector3().copy(presentation.target).addScaledVector(WORLD_UP, 0.62);
    this.projectiles.spawnVolley({
      authority: "indexed-replay",
      color: resolveTierColor(presentation.tier),
      count: resolveTierVolleyCount(presentation.tier),
      flightSeconds: 0.56 + origin.distanceTo(target) * 0.035,
      origin,
      ownerEntityId: safeInteger(presentation.attackerId),
      presentationId,
      seed: hashPresentationId(presentationId, presentation.attackerId, presentation.defenderId),
      spreadDegrees: presentation.tier === TroopTier.T3 ? 1.2 : 0.8,
      target,
      targetEntityId: safeInteger(presentation.defenderId),
      targetRadius: 0.48,
    });
  }
}

const WORLD_UP = new Vector3(0, 1, 0);

function supportsPresentation(troopType: TroopType): boolean {
  return troopType === TroopType.Archer || troopType === TroopType.Knight || troopType === TroopType.Paladin;
}

function resolveTierVolleyCount(tier: TroopTier): number {
  if (tier === TroopTier.T3) return 7;
  if (tier === TroopTier.T2) return 5;
  return 3;
}

function resolveTierColor(tier: TroopTier): Color {
  if (tier === TroopTier.T3) return new Color(0xb58cff);
  if (tier === TroopTier.T2) return new Color(0x9fc7d8);
  return new Color(0xcaa878);
}

function hashPresentationId(presentationId: string, attackerId: ID, defenderId: ID): number {
  const value = `${presentationId}:${String(attackerId)}:${String(defenderId)}`;
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

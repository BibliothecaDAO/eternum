import { TroopTier, TroopType } from "@bibliothecadao/types";
import { Scene, Vector3 } from "three";

import { MeleeImpactSystem } from "./melee-impact-system";

export interface CombatPresentation {
  origin: Readonly<Vector3>;
  target: Readonly<Vector3>;
  tier: TroopTier;
  troopType: TroopType;
}

/**
 * Owns transient attack visuals for the world map. Combat results never flow
 * back through this class; Cairo/native store remains the only gameplay authority.
 */
export class CombatPresentationCoordinator {
  private readonly meleeImpacts = new MeleeImpactSystem();
  private disposed = false;

  public constructor(scene: Scene) {
    scene.add(this.meleeImpacts.group);
  }

  public replayIndexed(presentation: CombatPresentation): void {
    if (this.disposed || !strikesInMelee(presentation.troopType)) return;
    const direction = new Vector3().copy(presentation.target).sub(presentation.origin);
    if (direction.lengthSq() < 1e-8) direction.set(0, 0, 1);
    else direction.normalize();
    this.meleeImpacts.spawn({ direction, target: presentation.target, tier: presentation.tier });
  }

  /** The far zoom band shows no combat FX; the systems keep simulating so nothing desynchronises. */
  public setVisible(visible: boolean): void {
    this.meleeImpacts.group.visible = visible;
  }

  public update(deltaSeconds: number): void {
    if (this.disposed) return;
    const elapsed = Number.isFinite(deltaSeconds) ? Math.min(Math.max(0, deltaSeconds), 0.1) : 0;
    this.meleeImpacts.update(elapsed);
  }

  public getStats(): ReturnType<MeleeImpactSystem["getStats"]> {
    return this.meleeImpacts.getStats();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.meleeImpacts.dispose();
  }
}

function strikesInMelee(troopType: TroopType): boolean {
  return troopType === TroopType.Knight || troopType === TroopType.Paladin;
}

import { troopRaiseShortReason, type TroopRaiseCost } from "@bibliothecadao/eternum";
import {
  message,
  RESOURCE_PRECISION,
  type ResourcesIds,
  formatWait,
  formatFigure,
  resourceName,
} from "@bibliothecadao/types";

import type { ResourcePrice } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import type { SelectedTroopCombo, TroopSelectionOption } from "./types";

/** Whole troops that fit both the stockpile and the selected army's remaining cap. */
export function resolveArmyTroopAvailability(available: number, capacityRemaining: number): number {
  return Math.max(0, Math.floor(Math.min(available, capacityRemaining)));
}

/** Where the selected troop comes from: the barracks on the realm board that trains it, and how fast it does now. */
export interface TroopSupply {
  name: string;
  /** Whole troops trained per hour now; unknown while the rate is not known, zero when no barracks trains it. */
  perHour: number | undefined;
  /** Seconds until a full army is on hand at that rate; null when nothing is training. */
  secondsToFullArmy: number | null;
}

interface TroopAvailabilityStatus {
  capacityRemaining: number | null;
  available: number;
  supply: TroopSupply;
}

interface ArmyCreationStatus extends TroopAvailabilityStatus {
  hasStructure: boolean;
  needsProvision: boolean;
  isExplorer: boolean;
  canCreateExplorer: boolean;
  hasFreeDirection: boolean;
  hasGuardSlot: boolean;
  troopCount: number;
  /** The structure holds what deploying these troops costs it (readTroopRaiseCost). */
  canPayRaise: boolean;
  isLoading: boolean;
}

/** Why no troop can be chosen at all, in a few words: the troop count is disabled and the order's button says why. */
export function resolveTroopAvailabilityReason(status: TroopAvailabilityStatus): string | null {
  if (status.capacityRemaining === null) return message("notice.loadingCapacity");
  if (status.capacityRemaining <= 0) return message("notice.troopCap");
  if (status.available < 1) return describeEmptyTroop(status.supply);
  return null;
}

export function resolveArmyCreationBlockedReason(status: ArmyCreationStatus): string | null {
  if (!status.hasStructure) return message("notice.loadingStructure");
  if (status.needsProvision) return message("notice.unprovisioned");
  if (status.isLoading) return message("notice.deploying");
  if (status.isExplorer && !status.canCreateExplorer) return message("notice.armyCap");
  if (!status.isExplorer && !status.hasGuardSlot) return message("notice.guardFull");
  if (status.isExplorer && !status.hasFreeDirection) return message("notice.noSpawn");
  const availabilityReason = resolveTroopAvailabilityReason(status);
  if (availabilityReason) return availabilityReason;
  if (status.capacityRemaining !== null && status.troopCount > status.capacityRemaining)
    return message("notice.troopCap");
  if (status.troopCount > status.available) return message("notice.shortTroops");
  if (status.troopCount <= 0) return message("notice.selectCount");
  if (!status.canPayRaise) return troopRaiseShortReason();
  return null;
}

export function troopRaisePrices(costs: TroopRaiseCost[] | undefined): ResourcePrice[] | undefined {
  const prices = (costs ?? [])
    .filter(({ amount }) => amount > 0n)
    .map(({ resource, amount }) => ({ resource, amount: Number(amount) / RESOURCE_PRECISION }));
  return prices.length > 0 ? prices : undefined;
}

export function describeTroopSource(name: string, inputs: readonly { resource: ResourcesIds; perTroop: number }[]) {
  const from = inputs.length
    ? words.armyCreation.fromEach(
        inputs.map(
          ({ resource, perTroop }) =>
            `${formatFigure(perTroop)} ${resourceName(resource, false, perTroop).toLowerCase()}`,
        ),
      )
    : "";
  return words.armyCreation.trainedAt(name, from);
}

function describeEmptyTroop(supply: TroopSupply): string {
  if (supply.perHour !== undefined && supply.perHour > 0 && supply.secondsToFullArmy !== null) {
    return words.armyCreation.noneYet(supply.name, formatWait(Math.ceil(supply.secondsToFullArmy)));
  }
  return words.armyManagement.noTroopsAvailable(supply.name);
}

/**
 * Opens on a troop the realm holds; with none on hand, on the first troop this mode lets the realm train, so the
 * empty state names a barracks the player can actually build.
 */
export function resolveInitialTroop(
  options: TroopSelectionOption[],
  isTrainable: (troop: SelectedTroopCombo) => boolean,
): SelectedTroopCombo | null {
  const troops = options.flatMap((option) =>
    option.tiers.map((tier) => ({ type: option.type, tier: tier.tier, available: tier.available })),
  );
  const chosen = troops.find((troop) => troop.available >= 1) ?? troops.find(isTrainable);
  return chosen ? { type: chosen.type, tier: chosen.tier } : null;
}

/**
 * The spawn direction a field army is raised in: the caller's fixed choice (a clicked hex), else the current choice
 * while it is still free, else the first free direction. A remembered choice an army now stands on never blocks the
 * form while another hex is free.
 */
export function resolveSpawnDirection<Direction>(
  current: Direction | null,
  free: readonly Direction[],
  fixed: Direction | undefined,
): Direction | null {
  if (fixed !== undefined) return fixed;
  if (current !== null && free.includes(current)) return current;
  return free[0] ?? null;
}

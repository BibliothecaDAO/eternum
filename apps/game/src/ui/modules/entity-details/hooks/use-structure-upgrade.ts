import { usePlayerNames } from "@/hooks/use-player-profile";
import { knownAmount } from "@/ui/utils/utils";
import { configManager, DEEP_PAYOUT_MODELS, getBalance, getRealmInfo, isViewerOwner } from "@bibliothecadao/eternum";
import { useInFlight } from "@/hooks/store/use-actions-in-flight";
import { type ChainTick, useNativeFacts, useNativeRow, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { rankName } from "@bibliothecadao/types";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { useCallback, useMemo } from "react";
import { useAccountAddress } from "@/hooks/store/use-account-store";

interface RawUpgradeCost {
  resource: number;
  amount: number;
}

interface UpgradeRequirement {
  resource: number;
  amount: number;
  current: number | undefined;
  progress: number;
}

interface StructureUpgradeResult {
  currentLevel: number;
  currentLevelName: string;
  nextLevel: number | null;
  nextLevelName: string | null;
  /** The game defines a recipe for the next level; without one the level cannot be taken, and is never free. */
  hasRecipe: boolean;
  /** The authoritative readiness: a next level, its recipe, and every requirement held. */
  canUpgrade: boolean;
  requirements: UpgradeRequirement[];
  isOwner: boolean;
  isMaxLevel: boolean;
  /** A level-up step (provision or level-up) for this realm is in flight from any surface. */
  isUpgradeLocked: boolean;
}

const BALANCE_MODELS = [
  ...DEEP_PAYOUT_MODELS,
  "StructureBuildings",
  "ResourceWeight",
  "ResourceBalance",
  "ResourceProduction",
] as const;

type UpgradePayment = { requirements: UpgradeRequirement[]; isHeld: boolean };

const NOTHING_TO_PAY: UpgradePayment = { requirements: [], isHeld: true };

const readUpgradePayment = (
  store: NativeFactStore,
  structureEntityId: number,
  costs: readonly RawUpgradeCost[],
  tick: number,
): UpgradePayment => {
  const held = costs.map(({ resource }) => knownAmount(getBalance(structureEntityId, resource, tick, store).balance));
  return {
    requirements: costs.map(({ resource, amount }, index) => {
      const current = held[index] === undefined ? undefined : Math.floor(held[index]);
      const progress = current === undefined ? 0 : amount > 0 ? Math.min(100, (current * 100) / amount) : 100;
      return { resource, amount, current, progress };
    }),
    isHeld: costs.every(({ amount }, index) => held[index] !== undefined && held[index] >= amount),
  };
};

export const useStructureUpgrade = (structureEntityId: number | null): StructureUpgradeResult | null => {
  const viewer = useAccountAddress();
  const isUpgradeLocked = useInFlight("castle", structureEntityId) !== undefined;
  const facts = useNativeFacts(BALANCE_MODELS);
  const liveStructure = useNativeRow(
    "Structure",
    structureEntityId
      ? {
          game_id: configManager.getActiveGameId(),
          entity_id: structureEntityId,
        }
      : undefined,
  );
  const names = usePlayerNames();
  const structureInfo = useMemo(
    () =>
      liveStructure && structureEntityId ? (getRealmInfo(structureEntityId, facts.store, names.text) ?? null) : null,
    [liveStructure, structureEntityId, facts, names],
  );

  const nextLevel = useMemo(() => {
    if (!structureInfo) return null;
    const candidate = structureInfo.level + 1;
    return candidate <= configManager.getMaxLevel(structureInfo.category) ? candidate : null;
  }, [structureInfo]);

  // Undefined when this game defines no recipe for the next level: that upgrade is then unavailable, never free.
  const rawCosts = useMemo<RawUpgradeCost[] | undefined>(() => {
    if (!nextLevel) return [];
    return configManager.getRealmUpgradeCosts(nextLevel);
  }, [nextLevel]);

  const costs = structureInfo && nextLevel ? rawCosts : undefined;
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) =>
      costs && structureEntityId ? readUpgradePayment(store, structureEntityId, costs, defaultTick) : NOTHING_TO_PAY,
    [costs, structureEntityId],
  );
  const { requirements, isHeld } = useTickSelection(BALANCE_MODELS, select);

  const canUpgrade = costs !== undefined && isHeld;

  if (!structureInfo) return null;

  return {
    currentLevel: structureInfo.level,
    currentLevelName: rankName(structureInfo.level),
    nextLevel,
    nextLevelName: nextLevel ? rankName(nextLevel) : null,
    hasRecipe: rawCosts !== undefined,
    canUpgrade,
    requirements,
    isOwner: isViewerOwner(structureInfo.owner, viewer),
    isMaxLevel: nextLevel === null,
    isUpgradeLocked,
  };
};

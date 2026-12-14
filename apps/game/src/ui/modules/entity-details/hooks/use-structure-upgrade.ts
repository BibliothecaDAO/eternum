import { usePlayerNames } from "@/hooks/use-player-profile";
import { knownAmount } from "@/ui/utils/utils";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { configManager, DEEP_PAYOUT_MODELS, getBalance, getRealmInfo, isViewerOwner } from "@bibliothecadao/eternum";
import { useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useNativeFacts, useNativeRow } from "@/hooks/helpers/use-native-facts";
import { rankName } from "@bibliothecadao/types";
import { useMemo } from "react";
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

export const useStructureUpgrade = (structureEntityId: number | null): StructureUpgradeResult | null => {
  const viewer = useAccountAddress();
  const currentDefaultTick = useCurrentDefaultTick();
  const isUpgradeLocked = useInFlight("castle", structureEntityId) !== undefined;
  const facts = useNativeFacts([
    ...DEEP_PAYOUT_MODELS,
    "StructureBuildings",
    "ResourceWeight",
    "ResourceBalance",
    "ResourceProduction",
  ]);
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

  const requirements = useMemo<UpgradeRequirement[]>(() => {
    if (!structureInfo || !nextLevel || !structureEntityId || !rawCosts) return [];
    return rawCosts.map((cost) => {
      const current = knownAmount(
        getBalance(structureEntityId, cost.resource, currentDefaultTick, facts.store).balance,
      );
      return {
        resource: cost.resource,
        amount: cost.amount,
        current,
        progress: current === undefined ? 0 : cost.amount > 0 ? Math.min(100, (current * 100) / cost.amount) : 100,
      };
    });
  }, [facts, currentDefaultTick, nextLevel, rawCosts, structureEntityId, structureInfo]);

  // A balance this client cannot see never meets a requirement.
  const canUpgrade =
    Boolean(structureInfo && nextLevel && rawCosts) &&
    requirements.every(({ current, amount }) => current !== undefined && current >= amount);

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

import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { HudButton, HudTransfer, HudWindowFoot } from "@/ui/design-system/kit/hud-elements";
import { ResourceIcon } from "@/ui/design-system/molecules/resource-icon";

import { configManager, divideByPrecision } from "@bibliothecadao/eternum";
import { useGame } from "@/hooks/context/game-context";
import { useNativeRow } from "@/hooks/helpers/use-native-facts";
import { useResourceManager } from "@/hooks/helpers/use-resources";
import { ActorType, ID, RelicRecipientType, RELICS, resources, formatExact, resourceName } from "@bibliothecadao/types";
import { useEffect, useMemo, useState } from "react";
import { getActorTypes, TransferDirection } from "./transfer-troops/transfer-direction";
import { toast } from "@/ui/features/event-feed/notify";
import { ARMY, TROOP_TRANSFER_WORDS } from "@/ui/design-system/kit/words";

const STRUCTURE_RELIC_IDS = new Set<number>(
  RELICS.filter(({ recipientType }) => recipientType === RelicRecipientType.Structure).map(({ id }) => id),
);

const EXPLORER_RELIC_IDS = new Set<number>(
  RELICS.filter(({ recipientType }) => recipientType === RelicRecipientType.Explorer).map(({ id }) => id),
);

const ALL_RELIC_IDS = new Set<number>([...STRUCTURE_RELIC_IDS, ...EXPLORER_RELIC_IDS]);

// Define the Resource type to match what the system calls expect
interface ResourceTransfer {
  resourceId: number;
  amount: number;
}

interface TransferResourcesContainerProps {
  selectedEntityId: ID;
  targetEntityId: ID;
  /** Resources go out of an army, into a structure or another army; none out of a structure to an army. */
  transferDirection: Exclude<TransferDirection, TransferDirection.StructureToExplorer>;
  onTransferComplete: () => void;
}

export const TransferResourcesContainer = ({
  selectedEntityId,
  targetEntityId,
  transferDirection,
  onTransferComplete,
}: TransferResourcesContainerProps) => {
  const {
    account: { account },
    setup: {
      systemCalls: { troop_structure_adjacent_transfer, troop_troop_adjacent_transfer },
    },
  } = useGame();
  const mode = useGameModeConfig();
  const currentDefaultTick = useCurrentDefaultTick();
  const actorTypes = useMemo(() => getActorTypes(transferDirection), [transferDirection]);
  const selectedResourceState = useResourceManager(selectedEntityId);
  const selectedStructure = useNativeRow("Structure", {
    game_id: configManager.getActiveGameId(),
    entity_id: selectedEntityId,
  });
  const targetStructure = useNativeRow("Structure", {
    game_id: configManager.getActiveGameId(),
    entity_id: targetEntityId,
  });

  const [loading, setLoading] = useState(false);
  const [selectedResources, setSelectedResources] = useState<ResourceTransfer[]>([]);
  const [resourceAmounts, setResourceAmounts] = useState<Record<number, number>>({});
  const [hasAutoSelected, setHasAutoSelected] = useState(false);
  useEffect(() => {
    // when transfer context changes, reset the selected resources
    setSelectedResources([]);
    setResourceAmounts({});
    setHasAutoSelected(false);
  }, [transferDirection, selectedEntityId, targetEntityId]);

  const availableResources = useMemo(() => {
    if (!selectedResourceState.hasResources()) return [];
    const allowedRelicIds = actorTypes.target === ActorType.Structure ? STRUCTURE_RELIC_IDS : ALL_RELIC_IDS;
    // A relic is offered when it is held and can be checked against capacity: its state and its weight rule known.
    return resources
      .filter(({ id }) => allowedRelicIds.has(id))
      .flatMap(({ id }) => {
        const held = selectedResourceState.balanceWithProduction(currentDefaultTick, id);
        return held && held.balance > 0 ? [{ resourceId: id, amount: held.balance }] : [];
      });
  }, [actorTypes.target, currentDefaultTick, selectedResourceState]);

  const hasSelectedResources = selectedResources.length > 0;
  const resourcesMidpoint = Math.ceil(availableResources.length / 2);
  const leftResources = availableResources.slice(0, resourcesMidpoint);
  const rightResources = availableResources.slice(resourcesMidpoint);

  useEffect(() => {
    if (
      transferDirection !== TransferDirection.ExplorerToStructure ||
      actorTypes.selected !== ActorType.Explorer ||
      actorTypes.target !== ActorType.Structure ||
      hasAutoSelected ||
      availableResources.length === 0 ||
      hasSelectedResources
    ) {
      return;
    }

    const newSelectedResources = availableResources.map((resource) => {
      const amount = divideByPrecision(resource.amount);
      return { ...resource, amount };
    });

    const newResourceAmounts = newSelectedResources.reduce(
      (acc, { resourceId, amount }) => {
        acc[resourceId] = amount;
        return acc;
      },
      {} as Record<number, number>,
    );

    setSelectedResources(newSelectedResources);
    setResourceAmounts(newResourceAmounts);
    setHasAutoSelected(true);
  }, [
    actorTypes.selected,
    actorTypes.target,
    availableResources,
    hasAutoSelected,
    hasSelectedResources,
    transferDirection,
  ]);

  useEffect(() => {
    const liveAmounts = new Map(
      availableResources.map(({ resourceId, amount }) => [resourceId, divideByPrecision(amount)]),
    );
    setSelectedResources((current) =>
      current.flatMap((resource) => {
        const liveAmount = liveAmounts.get(resource.resourceId);
        return liveAmount === undefined ? [] : [{ ...resource, amount: Math.min(resource.amount, liveAmount) }];
      }),
    );
    setResourceAmounts((current) =>
      Object.fromEntries(
        Object.entries(current).flatMap(([resourceId, amount]) => {
          const liveAmount = liveAmounts.get(Number(resourceId));
          return liveAmount === undefined ? [] : [[resourceId, Math.min(amount, liveAmount)]];
        }),
      ),
    );
  }, [availableResources]);

  // Handle resource selection
  const toggleResourceSelection = (resource: ResourceTransfer) => {
    const index = selectedResources.findIndex((r) => r.resourceId === resource.resourceId);

    if (index >= 0) {
      // Remove resource from selection
      setSelectedResources(selectedResources.filter((_, i) => i !== index));

      // Reset amount for this resource
      const newAmounts = { ...resourceAmounts };
      delete newAmounts[resource.resourceId];
      setResourceAmounts(newAmounts);
    } else {
      const defaultAmount = Math.max(0, divideByPrecision(resource.amount));

      setSelectedResources([...selectedResources, { ...resource, amount: defaultAmount }]);
      setResourceAmounts({ ...resourceAmounts, [resource.resourceId]: defaultAmount });
    }
  };

  // Handle resource amount change
  const handleResourceAmountChange = (resourceId: number, amount: number) => {
    // Ensure amount is within valid range
    const resource = availableResources.find((r) => r.resourceId === resourceId);
    if (!resource) return;

    const maxAmount = divideByPrecision(resource.amount);

    // Clamp amount between 0 and maxAmount
    const clampedAmount = Math.max(0, Math.min(amount, maxAmount));

    // Update resource amounts
    setResourceAmounts({ ...resourceAmounts, [resourceId]: clampedAmount });

    // Update selected resources
    setSelectedResources(
      selectedResources.map((r) => (r.resourceId === resourceId ? { ...r, amount: clampedAmount } : r)),
    );
  };

  // Handle selecting all resources
  const handleSelectAllResources = () => {
    if (availableResources.length === 0) return;

    const newSelectedResources: ResourceTransfer[] = [];
    const newResourceAmounts: Record<number, number> = {};

    for (const resource of availableResources) {
      const displayAmount = divideByPrecision(resource.amount);
      newSelectedResources.push({ ...resource, amount: displayAmount });
      newResourceAmounts[resource.resourceId] = displayAmount;
    }

    setSelectedResources(newSelectedResources);
    setResourceAmounts(newResourceAmounts);
  };

  // Handle unselecting all resources
  const handleUnselectAllResources = () => {
    setSelectedResources([]);
    setResourceAmounts({});
  };

  // Handle transfer
  const handleTransfer = async () => {
    if (!targetEntityId) return;

    try {
      setLoading(true);

      // Re-check every requested amount against the latest native store balance at
      // submit time. A source spend received while this panel is open must not
      // leave stale calldata behind in local selection state.
      const resourcesWithAmounts = selectedResources.flatMap((resource) => {
        const current = availableResources.find(({ resourceId }) => resourceId === resource.resourceId);
        if (!current) return [];
        const requestedAmount = resourceAmounts[resource.resourceId] ?? resource.amount;
        const amount = Math.min(requestedAmount, divideByPrecision(current.amount));
        return amount > 0 ? [{ resourceId: resource.resourceId, amount: amount * 10 ** 9 }] : [];
      });

      if (resourcesWithAmounts.length === 0) return;

      if (transferDirection === TransferDirection.ExplorerToStructure) {
        const calldata = {
          from_explorer_id: selectedEntityId,
          to_structure_id: targetEntityId,
          resources: resourcesWithAmounts,
        };
        await troop_structure_adjacent_transfer({
          signer: account,
          ...calldata,
        });
      } else if (transferDirection === TransferDirection.ExplorerToExplorer) {
        await troop_troop_adjacent_transfer({
          signer: account,
          from_troop_id: selectedEntityId,
          to_troop_id: targetEntityId,
          resources: resourcesWithAmounts,
        });
      }
      onTransferComplete();
    } catch (error) {
      toast.failed(error, TROOP_TRANSFER_WORDS.failed);
    } finally {
      setLoading(false);
    }
  };

  const renderResourceCard = (resource: (typeof availableResources)[number]) => {
    const isSelected = selectedResources.some((r) => r.resourceId === resource.resourceId);
    const displayAmount = divideByPrecision(resource.amount);

    return (
      <div
        key={resource.resourceId}
        data-selected={isSelected || undefined}
        className="ui-pick p-3 rounded-md border border-hud-line bg-hud-well"
      >
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center">
            <ResourceIcon resource={resource.resourceId} size="sm" withTooltip={false} />
            <span className="ml-2">{resourceName(resource.resourceId, false)}</span>
          </div>
          <HudButton kind="secondary" size="sm" onClick={() => toggleResourceSelection(resource)}>
            {isSelected ? TROOP_TRANSFER_WORDS.remove : TROOP_TRANSFER_WORDS.select}
          </HudButton>
        </div>

        <div className="flex items-center text-hud-body text-hud-accent mb-2 gap-2">
          <span>{TROOP_TRANSFER_WORDS.available(formatExact(displayAmount))}</span>
        </div>

        {isSelected && (
          <div className="mt-3">
            <HudTransfer
              rows={[
                {
                  icon: resourceMeaning(resource.resourceId),
                  name: resourceName(resource.resourceId, false),
                  held: displayAmount,
                  value: resourceAmounts[resource.resourceId] || 0,
                },
              ]}
              onChange={(_, amount) => handleResourceAmountChange(resource.resourceId, amount)}
            />
          </div>
        )}
      </div>
    );
  };

  const formatActorLabel = (actorType?: ActorType, entityId?: ID, entityName?: string | null) => {
    if (actorType === undefined || !entityId) return TROOP_TRANSFER_WORDS.unknown;
    if (actorType === ActorType.Structure) return entityName || "Structure";
    return actorType === ActorType.Explorer ? ARMY : TROOP_TRANSFER_WORDS.unknown;
  };

  const selectedStructureName = useMemo(() => {
    if (actorTypes.selected !== ActorType.Structure || !selectedStructure) return null;
    return mode.structure.getName(selectedStructure).name;
  }, [actorTypes.selected, selectedStructure, mode]);

  const targetStructureName = useMemo(() => {
    if (actorTypes.target !== ActorType.Structure || !targetStructure) return null;
    return mode.structure.getName(targetStructure).name;
  }, [actorTypes.target, targetStructure, mode]);

  const fromLabel = formatActorLabel(actorTypes.selected, selectedEntityId, selectedStructureName ?? undefined);
  const toLabel = formatActorLabel(actorTypes.target, targetEntityId, targetStructureName ?? undefined);

  return (
    <div className="flex flex-col h-full relative pb-32">
      {/* Top section with capacity info */}

      {/* Add Select All / Unselect All buttons here */}
      <div className="flex items-center justify-between mb-3 gap-3">
        <div className="flex items-center gap-2">
          <HudButton
            kind="secondary"
            size="sm"
            onClick={handleSelectAllResources}
            disabled={availableResources.length === 0}
          >
            {TROOP_TRANSFER_WORDS.selectAll}
          </HudButton>
          <HudButton
            kind="quiet"
            size="sm"
            onClick={handleUnselectAllResources}
            disabled={selectedResources.length === 0}
          >
            {TROOP_TRANSFER_WORDS.unselectAll}
          </HudButton>
        </div>
        <div className="text-hud-label text-hud-muted whitespace-nowrap">
          {fromLabel} → {toLabel}
        </div>
      </div>

      {availableResources.length === 0 ? (
        <p className="text-hud-muted">{TROOP_TRANSFER_WORDS.noRelics}</p>
      ) : (
        <div className="overflow-y-auto">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
            <div className="space-y-3">{leftResources.map(renderResourceCard)}</div>
            <div className="space-y-3">{rightResources.map(renderResourceCard)}</div>
          </div>
        </div>
      )}

      <HudWindowFoot>
        <HudButton
          kind="primary"
          onClick={handleTransfer}
          busy={loading ? TROOP_TRANSFER_WORDS.processing : undefined}
          disabled={
            selectedResources.length === 0 || selectedResources.every((r) => (resourceAmounts[r.resourceId] || 0) === 0)
          }
        >
          {TROOP_TRANSFER_WORDS.relics}
        </HudButton>
      </HudWindowFoot>
    </div>
  );
};

import { words } from "@/ui/design-system/kit/words";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useStructureEntityDetail } from "@/ui/features/world/components/entities/hooks/use-structure-entity-detail";
import {
  type StructureProductionSummary,
  useStructureProductionSummary,
} from "@/ui/features/world/components/entities/structure-production-summary";
import { Icon } from "@/ui/design-system/icon";
import { HudIconButton, HudPanel } from "@/ui/design-system/kit/hud-elements";
import { formatUsedBuildingTilesLabel } from "@/ui/features/world/containers/structure-status";
import type { StructureWithMetadata } from "@/ui/features/world/containers/top-header/structure-picker/chip";
import { divideByPrecision, type ResourceManager } from "@bibliothecadao/eternum";
import { safeInteger } from "@bibliothecadao/eternum/game-client";
import {
  getResourceTiers,
  type ID,
  ResourcesIds,
  formatCount,
  formatExact,
  formatAmount,
  resourceName,
} from "@bibliothecadao/types";
import { useMemo } from "react";
import { ProductionStatusBadge } from "@/ui/shared";
import { resourcesInTierOrder } from "@/ui/shared/resource-tier-order";

export const RealmCard = ({ holding }: { holding: StructureWithMetadata | null }) => {
  const entityId = useUIStore((state) => state.structureEntityId);
  const detail = useStructureEntityDetail({ structureEntityId: entityId });
  const summary = useStructureProductionSummary(detail.structure, detail.resources);
  if (detail.isLoadingStructure || !detail.structure || !detail.isMine) return null;
  return (
    <HudPanel
      label={words.holdings.selectedHolding}
      title={detail.structureName ?? detail.typeLabel ?? words.holdings.holding}
      cue={<RenameButton entityId={entityId} />}
      className="flex min-h-0 flex-col"
      bodyClassName="min-h-0 overflow-y-auto scrollbar-thin"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <HoldingLine holding={holding} />
        <ResourceRings resources={detail.resources} summary={summary} />
      </div>
    </HudPanel>
  );
};

/** Rename, beside the holding's name in its panel's header. */
const RenameButton = ({ entityId }: { entityId: ID }) => {
  const rename = useUIStore((state) => state.setPendingRenameStructureEntityId);
  return (
    <HudIconButton
      icon="edit"
      label={words.holdings.rename}
      kind="quiet"
      size="sm"
      onClick={() => rename(safeInteger(entityId))}
    />
  );
};

const HoldingLine = ({ holding }: { holding: StructureWithMetadata | null }) => {
  if (!holding || holding.buildingTilesOccupied === null || holding.buildingTilesTotal === null) return null;
  return (
    <div className="flex min-h-9 items-center gap-4 text-hud-strong tabular-nums text-hud-ink">
      <span
        className="flex items-center gap-1.5"
        data-tip={words.holdings.buildingSlots(holding.buildingTilesOccupied, holding.buildingTilesTotal)}
      >
        <Icon name="hexagon" size={16} />
        {formatUsedBuildingTilesLabel(holding.buildingTilesOccupied, holding.buildingTilesTotal)}
      </span>
    </div>
  );
};

type ResourceReading = {
  resourceId: ResourcesIds;
  held: number;
  buildings: number;
  producing: boolean;
  secondsLeft: number | null;
};

/** What a holding makes or holds, in the classic HUD's tier order: never a resource it neither makes nor holds. */
const useResourceReadings = (resources: ResourceManager | null | undefined, summary: StructureProductionSummary) => {
  const now = useCurrentDefaultTick();
  return useMemo<ResourceReading[]>(() => {
    const held = new Map<number, number>();
    for (const balance of resources?.balances(now) ?? []) {
      held.set(Number(balance.resourceId), divideByPrecision(Number(balance.amount)));
    }
    const made = new Map(summary.items.map((item) => [item.resourceId, item]));
    return resourcesInTierOrder(getResourceTiers() as Record<string, ResourcesIds[]>).flatMap((resourceId) => {
      const item = made.get(resourceId);
      const amount = held.get(resourceId) ?? 0;
      if (!item && amount <= 0) return [];
      return [
        {
          resourceId,
          held: amount,
          buildings: item?.totalBuildings ?? 0,
          producing: Boolean(item?.isProducing),
          secondsLeft: item?.timeRemainingSeconds ?? null,
        },
      ];
    });
  }, [resources, summary, now]);
};

/** The holding's resources as the one resource ring, five to a row. */
const ResourceRings = ({
  resources,
  summary,
}: {
  resources: ResourceManager | null | undefined;
  summary: StructureProductionSummary;
}) => {
  const readings = useResourceReadings(resources, summary);
  if (readings.length === 0)
    return <p className="text-hud-body text-hud-muted">{words.structurePanel.noResourcesYet}</p>;
  return (
    <ul aria-label={words.realmCard.stores} className="grid grid-cols-5 justify-items-center gap-y-5 pb-2 pt-2">
      {readings.map((reading) => (
        <li key={reading.resourceId} aria-label={describeResource(reading)}>
          <ProductionStatusBadge
            resource={reading.resourceId}
            isProducing={reading.producing}
            timeRemainingSeconds={reading.secondsLeft}
            buildings={reading.buildings}
            amount={formatAmount(Math.floor(reading.held))}
          />
        </li>
      ))}
    </ul>
  );
};

/** "Wheat · 12,400 held · 3 buildings": what the holding has of it; the ring inside reads its production. */
const describeResource = ({ resourceId, held, buildings }: ResourceReading): string => {
  const parts = [`${resourceName(resourceId, false)} · ${formatExact(Math.floor(held))} held`];
  if (buildings > 0) parts.push(formatCount(buildings, words.count.building));
  return parts.join(" · ");
};

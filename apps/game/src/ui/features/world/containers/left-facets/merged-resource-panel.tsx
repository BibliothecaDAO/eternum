import { memo, useCallback, useMemo, useRef } from "react";

import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { ProductionStatusBadge } from "@/ui/shared";
import { resourcesInTierOrder } from "@/ui/shared/resource-tier-order";
import type { StructureProductionSummary } from "@/ui/features/world/components/entities/structure-production-summary";
import { divideByPrecision, type ResourceManager } from "@bibliothecadao/eternum";
import { getResourceTiers, ResourcesIds, formatAmount } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

type ProductionItem = StructureProductionSummary["items"][number];

const ACCRUAL_SWEEP_INTERVAL_MS = 60_000;

interface MergedResourcePanelProps {
  resources?: ResourceManager | null;
  productionSummary: StructureProductionSummary;
}

export const MergedResourcePanel = memo(({ resources, productionSummary }: MergedResourcePanelProps) => {
  const now = useCurrentDefaultTick();
  const currentTime = now * 1000;

  const accrualSweeps = useRef(new Map<ResourcesIds, { label: string | undefined; at: number; key: number }>());
  const resolveAccrualKey = useCallback(
    (resourceId: ResourcesIds, label: string | undefined): number => {
      const previous = accrualSweeps.current.get(resourceId);
      if (!previous) {
        accrualSweeps.current.set(resourceId, { label, at: currentTime, key: 0 });
        return 0;
      }
      if (label === previous.label || currentTime - previous.at < ACCRUAL_SWEEP_INTERVAL_MS) {
        previous.label = label;
        return previous.key;
      }
      const next = { label, at: currentTime, key: previous.key + 1 };
      accrualSweeps.current.set(resourceId, next);
      return next.key;
    },
    [currentTime],
  );

  const balanceMap = useMemo(() => {
    const map = new Map<number, number>();
    if (!resources) return map;
    for (const balance of resources.balances(now) ?? []) {
      map.set(Number(balance.resourceId), divideByPrecision(Number(balance.amount)));
    }
    return map;
  }, [resources, now]);

  const productionMap = useMemo(() => {
    const map = new Map<number, ProductionItem>();
    for (const item of productionSummary.items) {
      map.set(item.resourceId, item);
    }
    return map;
  }, [productionSummary]);

  const ringOrder = useMemo(() => resourcesInTierOrder(getResourceTiers() as Record<string, ResourcesIds[]>), []);

  const renderToken = useCallback(
    (resourceId: ResourcesIds) => {
      const item = productionMap.get(resourceId);
      const balance = balanceMap.get(resourceId) ?? 0;
      if (!item && balance <= 0) return null;

      const effectiveRemaining = item?.timeRemainingSeconds ?? null;
      const balanceLabel = balance > 0 ? formatAmount(Math.floor(balance)) : undefined;

      return (
        <div key={resourceId} className="relative inline-flex h-12 w-12 shrink-0">
          <ProductionStatusBadge
            resource={resourceId}
            isProducing={Boolean(item?.isProducing)}
            timeRemainingSeconds={effectiveRemaining}
            showTooltip
            buildings={item?.totalBuildings ?? 0}
            amount={balanceLabel}
            accrualKey={resolveAccrualKey(resourceId, balanceLabel)}
          />
        </div>
      );
    },
    [balanceMap, resolveAccrualKey, productionMap],
  );

  const tokens = useMemo(() => ringOrder.map(renderToken).filter(Boolean), [ringOrder, renderToken]);

  if (tokens.length === 0) {
    return <p className="text-hud-label italic text-hud-muted">{words.structurePanel.noResourcesYet}</p>;
  }

  return (
    <div className="max-h-hud-ring-rows overflow-y-auto overscroll-contain">
      <div className="flex max-w-full flex-wrap justify-start gap-x-4 gap-y-5 px-5 pb-3 pt-3">{tokens}</div>
    </div>
  );
});

MergedResourcePanel.displayName = "MergedResourcePanel";

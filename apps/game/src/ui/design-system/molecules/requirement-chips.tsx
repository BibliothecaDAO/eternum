import { ResourceIcon } from "@/ui/design-system/molecules/resource-icon";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { formatIncomingEta } from "@/ui/modules/entity-details/hooks/use-structure-upgrade";
import { sharedWords, ResourcesIds, formatExact } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { HudChip } from "@/ui/design-system/kit/hud-elements";

export interface ResourceRequirement {
  resource: ResourcesIds;
  /** Held now, in whole units; undefined while the balance is unknown. */
  current: number | undefined;
  /** Needed, in whole units. */
  amount: number;
  incoming?: { amount: number; etaSeconds: number } | null;
}

/** A cost as chips, one per resource, each read as every cost reads (costLine), in bad while short. */
export const RequirementChips = ({
  requirements,
  className,
}: {
  requirements: ResourceRequirement[] | undefined;
  className?: string;
}) => (
  <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
    {requirements === undefined && <HudChip>{sharedWords.unknown}</HudChip>}
    {requirements?.map((req) => {
      const isMet = req.current !== undefined && req.current >= req.amount;
      const incomingTitle = req.incoming
        ? ` (${words.topBar.inTransit(formatExact(Math.floor(req.incoming.amount)), formatIncomingEta(req.incoming.etaSeconds))})`
        : "";
      return (
        <span
          key={`${req.resource}-${req.amount}`}
          data-tip={`${words.costLine(req.amount, req.current, req.resource)}${incomingTitle}`}
        >
          <HudChip tone={isMet ? undefined : "bad"}>
            <ResourceIcon withTooltip={false} resource={req.resource} size="xs" />
            {words.costLine(req.amount, req.current)}
            {req.incoming && <span className="text-hud-good">↑</span>}
          </HudChip>
        </span>
      );
    })}
  </div>
);

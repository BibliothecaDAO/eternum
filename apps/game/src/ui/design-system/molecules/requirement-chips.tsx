import { ResourceIcon } from "@/ui/design-system/molecules/resource-icon";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { sharedWords, ResourcesIds } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { HudChip } from "@/ui/design-system/kit/hud-elements";

interface ResourceRequirement {
  resource: ResourcesIds;
  /** Held now, in whole units; undefined while the balance is unknown. */
  current: number | undefined;
  /** Needed, in whole units. */
  amount: number;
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
      return (
        <span key={`${req.resource}-${req.amount}`} data-tip={words.costLine(req.amount, req.current, req.resource)}>
          <HudChip tone={isMet ? undefined : "bad"}>
            <ResourceIcon withTooltip={false} resource={req.resource} size="xs" />
            {words.costLine(req.amount, req.current)}
          </HudChip>
        </span>
      );
    })}
  </div>
);

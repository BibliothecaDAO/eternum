import { realmShortfall } from "@/ui/design-system/kit/reasons";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import { resourcePriceKind } from "@/ui/design-system/kit/price-faces";
import {
  resolveConstructionBuildability,
  type ConstructionBuildabilityInput,
} from "@bibliothecadao/eternum/automation";

export type Holdings = {
  held: (resource: number) => number | undefined;
  perHour: (resource: number) => number | undefined;
};

export const buildRefusal = ({
  cost,
  holdings,
  ...building
}: ConstructionBuildabilityInput & {
  cost: readonly { resource: number; amount: number }[];
  holdings: Holdings;
}): Refusal | undefined => {
  const short = cost.find(({ resource, amount }) => (holdings.held(resource) ?? 0) < amount);
  if (short)
    return {
      reason: realmShortfall(
        resourcePriceKind(short.resource),
        holdings.held(short.resource),
        short.amount,
        holdings.perHour(short.resource),
      ),
    };
  const verdict = resolveConstructionBuildability(building);
  return verdict.canSubmit ? undefined : { reason: { kind: "failed", line: verdict.reason ?? "" } };
};

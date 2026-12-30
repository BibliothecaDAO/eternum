import { realmShortfall, type Stock } from "@/ui/design-system/kit/reasons";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import { resourcePriceKind } from "@/ui/design-system/kit/price-faces";
import {
  resolveConstructionBuildability,
  type ConstructionBuildabilityInput,
} from "@bibliothecadao/eternum/automation";

export type StockOf = (resource: number) => Stock;

export const buildRefusal = ({
  cost,
  stockOf,
  ...building
}: ConstructionBuildabilityInput & {
  cost: readonly { resource: number; amount: number }[];
  stockOf: StockOf;
}): Refusal | undefined => {
  const short = cost.find(({ resource, amount }) => (stockOf(resource).held ?? 0) < amount);
  if (short)
    return {
      reason: realmShortfall(resourcePriceKind(short.resource), stockOf(short.resource), short.amount),
    };
  const verdict = resolveConstructionBuildability(building);
  return verdict.canSubmit ? undefined : { reason: { kind: "failed", line: verdict.reason ?? "" } };
};

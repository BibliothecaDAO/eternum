import { type Reason, realmShortfall } from "@/ui/design-system/kit/reasons";

import { type Need, needLine, type TreeNode } from "./research-tree";

type PriceNeed = Extract<Need, { kind: "essence" }>;

export type PerHour = (kind: PriceNeed["kind"]) => number | undefined;

export const isPrice = (need: Need): need is PriceNeed => need.kind === "essence";

export const researchPrices = (node: TreeNode) =>
  node.needs.filter(isPrice).map(({ kind, need, met }) => ({ of: kind, amount: need, short: !met }));

export const researchReason = (need: Need, perHour: PerHour): Reason =>
  isPrice(need)
    ? realmShortfall(
        need.kind,
        { held: Math.floor(need.have), perHour: perHour(need.kind), limit: undefined },
        need.need,
      )
    : { kind: "failed", line: needLine(need) };

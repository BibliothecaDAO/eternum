import { formatAmount, formatGain, resourceName, ResourcesIds } from "@bibliothecadao/types";
import type { IconMeaning } from "@/ui/design-system/icon";

import { words } from "@/ui/design-system/kit/words";

export type DayTotals = {
  reveals: number | undefined;
  cleared: number | undefined;
  essence: number | undefined;
  labor: number | undefined;
};

export const dayTotalCells = (totals: DayTotals): TotalCell[] => [
  { total: "reveals", icon: "explore", name: words.reveals, value: formatAmount(totals.reveals) },
  { total: "cleared", icon: "flag", name: words.sitesCleared, value: formatAmount(totals.cleared) },
  { total: "labor", icon: "labor", name: resourceName(ResourcesIds.Labor, true), value: formatGain(totals.labor) },
  { total: "essence", icon: "essence", name: words.essence, value: formatGain(totals.essence) },
];

type TotalCell = { total: keyof DayTotals; icon: IconMeaning; name: string; value: string };

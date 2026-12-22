import { structureMeaning } from "@/ui/design-system/domain-icon-meaning";
import { type IconMeaning } from "@/ui/design-system/icon";

import { frontierSiteName, StructureType } from "@bibliothecadao/types";
import type { SiteKind } from "@bibliothecadao/eternum";

export const TARGET_MARKS: Record<SiteKind, { word: string; icon: IconMeaning }> = {
  Camp: { word: frontierSiteName(StructureType.Camp), icon: structureMeaning(StructureType.Camp, "frontier") },
  Rift: { word: frontierSiteName(StructureType.Rift), icon: structureMeaning(StructureType.Rift, "frontier") },
  Ruin: { word: frontierSiteName(StructureType.Ruin), icon: structureMeaning(StructureType.Ruin, "frontier") },
  Beasts: { word: frontierSiteName(StructureType.Beasts), icon: structureMeaning(StructureType.Beasts, "frontier") },
  VeilBoss: {
    word: frontierSiteName(StructureType.VeilBoss),
    icon: structureMeaning(StructureType.VeilBoss, "frontier"),
  },
  DeepShadow: {
    word: frontierSiteName(StructureType.DeepShadow),
    icon: structureMeaning(StructureType.DeepShadow, "frontier"),
  },
};

export const attackTargetName = (kind: SiteKind, guard?: { name: string }): string =>
  frontierSiteName(StructureType[kind], guard);

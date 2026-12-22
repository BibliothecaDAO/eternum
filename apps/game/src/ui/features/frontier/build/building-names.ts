import { buildingMeaning } from "@/ui/design-system/domain-icon-meaning";
import { type IconMeaning } from "@/ui/design-system/icon";

import { type BuildingType, frontierBuildingForms, type PluralForms } from "@bibliothecadao/types";

export const buildingName = (category: BuildingType): string => {
  const forms = buildingForms(category);
  return forms.one ?? forms.other;
};

export const buildingForms = (category: BuildingType): PluralForms => {
  const forms = frontierBuildingForms(category);
  if (!forms) throw new Error(`Frontier counts no building ${category}`);
  return forms;
};

export const buildingIcon = (category: BuildingType): IconMeaning => {
  buildingForms(category);
  return buildingMeaning(category, true);
};

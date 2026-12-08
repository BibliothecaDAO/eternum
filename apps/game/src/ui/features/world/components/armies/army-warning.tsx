import {
  formatArmyFoodRequirement,
  getArmyFoodRequirementLabel,
  ARMY_WARNING_WORDS,
  getArmyReadinessTitle,
} from "@/ui/design-system/kit/words";
import { Icon as SemanticIcon } from "@/ui/design-system/icon";

import type { ReactNode } from "react";

import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { HudChip } from "@/ui/design-system/kit/hud-elements";

import type { ArmyMovementReadiness } from "./army-movement-readiness";

interface ArmyWarningProps {
  readiness: ArmyMovementReadiness;
}

export const ArmyWarning = ({ readiness }: ArmyWarningProps) => {
  const gameMode = useGameModeConfig();
  const foodRequirementLabel = getArmyFoodRequirementLabel(gameMode.id);

  const { hasTravelStaminaWarning, hasExploreStaminaWarning, foodWarnings, minTravelStamina, minExploreStamina } =
    readiness;

  const hasTravelFoodWarning = foodWarnings.travel.hasWarning;
  const hasExploreFoodWarning = foodWarnings.explore.hasWarning;
  const hasWarnings = hasTravelStaminaWarning || hasExploreStaminaWarning || foodWarnings.combined.hasWarning;
  const statusTitle = getArmyReadinessTitle({
    hasTravelStaminaWarning,
    hasExploreStaminaWarning,
    hasTravelFoodWarning,
    hasExploreFoodWarning,
  });
  const missingFoodText = getMissingFoodText(foodWarnings.combined, foodRequirementLabel);
  const missingTravelFoodText = getMissingFoodText(foodWarnings.travel, foodRequirementLabel);
  const missingExploreFoodText = getMissingFoodText(foodWarnings.explore, foodRequirementLabel);

  const travelTitle = formatRequirementTitle({
    readyLabel: ARMY_WARNING_WORDS.travelReady,
    needs: ARMY_WARNING_WORDS.travelNeeds,
    requirements: [
      hasTravelStaminaWarning ? ARMY_WARNING_WORDS.staminaAtLeast(minTravelStamina) : null,
      hasTravelFoodWarning ? missingTravelFoodText : null,
    ],
  });
  const exploreTitle = formatRequirementTitle({
    readyLabel: ARMY_WARNING_WORDS.exploreReady,
    needs: ARMY_WARNING_WORDS.exploreNeeds,
    requirements: [
      hasExploreStaminaWarning ? ARMY_WARNING_WORDS.staminaAtLeast(minExploreStamina) : null,
      hasExploreFoodWarning ? missingExploreFoodText : null,
    ],
  });
  const supplyTitle = foodWarnings.combined.hasWarning
    ? ARMY_WARNING_WORDS.missing(missingFoodText)
    : ARMY_WARNING_WORDS.foodReady(foodRequirementLabel);

  const statusDescription = hasWarnings
    ? missingFoodText
      ? ARMY_WARNING_WORDS.statusMissing(statusTitle, missingFoodText)
      : statusTitle
    : ARMY_WARNING_WORDS.statusReady(statusTitle, foodRequirementLabel);

  return (
    <div aria-label={statusDescription} title={statusDescription} className="flex items-center justify-end gap-1">
      <ReadinessIcon
        icon={<SemanticIcon name="route" className="h-3.5 w-3.5" />}
        active={!hasTravelStaminaWarning && !hasTravelFoodWarning}
        title={travelTitle}
      />
      <ReadinessIcon
        icon={<SemanticIcon name="watch" className="h-3.5 w-3.5" />}
        active={!hasExploreStaminaWarning && !hasExploreFoodWarning}
        title={exploreTitle}
      />
      <ReadinessIcon
        icon={<SemanticIcon name="wheat" className="h-3.5 w-3.5" />}
        active={!foodWarnings.combined.hasWarning}
        title={supplyTitle}
      />
    </div>
  );
};

const getMissingFoodText = (foodWarning: { missingWheat: number; missingFish: number }, foodRequirementLabel: string) =>
  formatArmyFoodRequirement({
    missingWheat: foodWarning.missingWheat,
    missingFish: foodWarning.missingFish,
    wheatLabel: foodRequirementLabel,
  });

const formatRequirementTitle = ({
  readyLabel,
  needs,
  requirements,
}: {
  readyLabel: string;
  needs: (missing: string[]) => string;
  requirements: Array<string | null>;
}) => {
  const missingRequirements = requirements.filter((requirement): requirement is string => Boolean(requirement));

  if (missingRequirements.length === 0) return readyLabel;

  return needs(missingRequirements);
};

const ReadinessIcon = ({ icon, active, title }: { icon: ReactNode; active: boolean; title: string }) => (
  <span aria-label={title} title={title} className="flex shrink-0">
    <HudChip tone={active ? "good" : "bad"}>{icon}</HudChip>
  </span>
);

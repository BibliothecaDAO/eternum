import { HudNotice, HudTabs } from "@/ui/design-system/kit/hud-elements";
import { sharedWords } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

interface ArmyTypeToggleProps {
  armyType: boolean;
  canCreateAttackArmy: boolean;
  canCreateDefenseArmy: boolean;
  canInteractWithDefense: boolean;
  currentExplorersCount: number;
  /** Undefined while the structure is unknown. */
  maxExplorers: number | undefined;
  currentGuardsCount: number | undefined;
  maxGuards: number;
  onSelect: (isAttack: boolean) => void;
}

export const ArmyTypeToggle = ({
  armyType,
  canCreateAttackArmy,
  canCreateDefenseArmy,
  canInteractWithDefense,
  currentExplorersCount,
  maxExplorers,
  currentGuardsCount,
  maxGuards,
  onSelect,
}: ArmyTypeToggleProps) => {
  const hasDefenseArmies = currentGuardsCount !== undefined && currentGuardsCount > 0;

  // A full cap is where the realm stands, not a mistake: said plainly, with what lifts it.
  const limitMessage = armyType
    ? maxExplorers === undefined
      ? words.armyCreation.limitUnknown
      : words.armyCreation.fieldSlotsInUse(maxExplorers)
    : hasDefenseArmies
      ? words.armyCreation.defenseSlotsHold(maxGuards)
      : words.armyCreation.noDefenseSlots;

  const shouldShowLimitWarning = (armyType && !canCreateAttackArmy) || (!armyType && !canCreateDefenseArmy);

  return (
    <div className="space-y-2">
      <HudTabs
        tabs={[
          {
            key: "attack",
            label: words.armyCreation.attackTab(currentExplorersCount, maxExplorers ?? sharedWords.unknown),
            title: words.armyCreation.attackTitle(currentExplorersCount, maxExplorers ?? sharedWords.unknown),
          },
          {
            key: "defense",
            label: words.armyCreation.defenseTab(currentGuardsCount ?? sharedWords.unknown, maxGuards),
            title: words.armyCreation.defenseTitle(currentGuardsCount ?? sharedWords.unknown, maxGuards),
            disabled: !canInteractWithDefense,
          },
        ]}
        value={armyType ? "attack" : "defense"}
        onChange={(key) => onSelect(key === "attack")}
      />
      {shouldShowLimitWarning && <HudNotice line={limitMessage} />}
    </div>
  );
};

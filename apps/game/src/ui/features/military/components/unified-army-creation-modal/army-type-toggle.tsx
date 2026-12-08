import { HudNotice, HudTabs } from "@/ui/design-system/kit/hud-elements";
import { UNKNOWN } from "@bibliothecadao/types";
import { ARMY_CREATION_WORDS } from "@/ui/design-system/kit/words";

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
      ? ARMY_CREATION_WORDS.limitUnknown
      : ARMY_CREATION_WORDS.fieldSlotsInUse(maxExplorers)
    : hasDefenseArmies
      ? ARMY_CREATION_WORDS.defenseSlotsHold(maxGuards)
      : ARMY_CREATION_WORDS.noDefenseSlots;

  const shouldShowLimitWarning = (armyType && !canCreateAttackArmy) || (!armyType && !canCreateDefenseArmy);

  return (
    <div className="space-y-2">
      <HudTabs
        tabs={[
          {
            key: "attack",
            label: ARMY_CREATION_WORDS.attackTab(currentExplorersCount, maxExplorers ?? UNKNOWN),
            title: ARMY_CREATION_WORDS.attackTitle(currentExplorersCount, maxExplorers ?? UNKNOWN),
          },
          {
            key: "defense",
            label: ARMY_CREATION_WORDS.defenseTab(currentGuardsCount ?? UNKNOWN, maxGuards),
            title: ARMY_CREATION_WORDS.defenseTitle(currentGuardsCount ?? UNKNOWN, maxGuards),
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

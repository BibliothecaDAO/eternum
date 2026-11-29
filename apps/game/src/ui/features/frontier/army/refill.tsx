import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { REFILLING, SHOP_WORDS } from "@/ui/design-system/kit/words";

export const RefillButton = ({
  held,
  refilling = false,
  onRefill,
}: {
  held: number | undefined;
  refilling?: boolean;
  onRefill: () => void;
}) => {
  if (held === undefined || held < 1) return null;
  return (
    <HudButton
      kind="secondary"
      size="sm"
      icon={shopItemMeaning("StaminaRefill")}
      busy={refilling ? REFILLING : undefined}
      data-use-stamina-refill=""
      onClick={onRefill}
    >
      <span className="tabular-nums">{SHOP_WORDS.refillItemShort(held)}</span>
    </HudButton>
  );
};

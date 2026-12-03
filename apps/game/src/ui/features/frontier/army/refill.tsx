import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { REFILLING, SHOP_WORDS } from "@/ui/design-system/kit/words";

export const RefillButton = ({
  held,
  refilling = false,
  onRefill,
  onShop,
}: {
  held: number | undefined;
  refilling?: boolean;
  onRefill: () => void;
  onShop: () => void;
}) => {
  if (held === undefined) return null;
  const usesOne = held > 0;
  return (
    <HudButton
      kind="secondary"
      size="sm"
      icon={shopItemMeaning("StaminaRefill")}
      busy={refilling ? REFILLING : undefined}
      data-use-stamina-refill={usesOne ? "" : undefined}
      data-shop-stamina-refill={usesOne ? undefined : ""}
      onClick={usesOne ? onRefill : onShop}
    >
      <span className="tabular-nums">{SHOP_WORDS.refillItemShort(held)}</span>
    </HudButton>
  );
};

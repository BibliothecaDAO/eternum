import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { REFILLING, SHOP_WORDS } from "@/ui/design-system/kit/words";

import { SHOP_ITEM_PRICE } from "@bibliothecadao/eternum/game-client";

const refillOutOfReach = (held: number | undefined): boolean => held === undefined || held < 1;

export const RefillButton = ({
  held,
  refilling = false,
  onRefill,
}: {
  held: number | undefined;
  refilling?: boolean;
  onRefill: () => void;
}) => {
  const short = refillOutOfReach(held);
  const count = Math.max(0, held ?? 0);
  const hint = SHOP_WORDS.noRefillsHeld(SHOP_ITEM_PRICE.StaminaRefill);
  return (
    <HudButton
      kind="secondary"
      icon={shopItemMeaning("StaminaRefill")}
      tone={short ? "bad" : undefined}
      disabled={short}
      busy={refilling ? REFILLING : undefined}
      title={short ? hint : undefined}
      data-use-stamina-refill=""
      onClick={onRefill}
    >
      {SHOP_WORDS.refillItemShort(count)}
    </HudButton>
  );
};

export const RefillPrice = ({
  max,
  held,
  refilling = false,
  onRefill,
}: {
  max: number;
  held: number | undefined;
  refilling?: boolean;
  onRefill: () => void;
}) => {
  const short = refillOutOfReach(held);
  const count = Math.max(0, held ?? 0);
  const hint = SHOP_WORDS.noRefillsHeld(SHOP_ITEM_PRICE.StaminaRefill);
  const label = SHOP_WORDS.refillItem(max, count);
  return (
    <HudButton
      kind="secondary"
      icon={shopItemMeaning("StaminaRefill")}
      tone={short ? "bad" : undefined}
      disabled={short}
      busy={refilling ? REFILLING : undefined}
      title={short ? hint : undefined}
      aria-label={short ? `${label} · ${hint}` : label}
      data-use-stamina-refill=""
      onClick={onRefill}
    >
      <span className="tabular-nums">{label}</span>
    </HudButton>
  );
};

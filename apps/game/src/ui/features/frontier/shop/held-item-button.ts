import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { image, type UiNode } from "@/three/ui/ui-node";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";

import type { HeldItemView } from "./use-held-item";

export const heldItemButton = (
  { item, uses, label, busy, disabled, press }: HeldItemView,
  look: HudLook,
  gain?: string,
): UiNode => {
  const button = kitOf(look).button(uses && gain ? `${label} ${gain}` : label, press, {
    kind: uses ? "primary" : "secondary",
    size: "small",
    iconUrl: iconUrl(shopItemMeaning(item)),
    end: uses ? undefined : image(iconUrl("shop"), 14),
    busy,
    disabled,
  });
  const told = { "data-held-item": item, "data-held-item-press": uses ? "use" : "shop" };
  return {
    ...button,
    element: button.element && { ...button.element, attributes: { ...button.element.attributes, ...told } },
  };
};

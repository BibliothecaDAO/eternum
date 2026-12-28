import { armyFaceMeaning } from "@/ui/design-system/army-face";
import { TroopType } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

import { cannotExplore } from "../shop/held-item-press";
import type { SlotView } from "./army-view";
import type { PlaceView } from "./places";

const newsOf = (slots: readonly SlotView[]): PlaceView["count"] => {
  const waiting = slots.filter((slot) => slot.kind === "army" && slot.oathWaiting).length;
  if (waiting > 0) return { value: String(waiting), label: words.oathWaiting };
  return slots.some((slot) => slot.kind === "open" && slot.lit) ? { value: "1", label: words.deployWord } : undefined;
};

export const armiesDoor = (slots: readonly SlotView[] | null, press: () => void): PlaceView => {
  if (!slots)
    return {
      key: "armies",
      label: words.armies,
      icon: "pack-swords-shields-5",
      spoken: words.armies,
      current: false,
      expanded: false,
      press,
    };
  const ready = slots.filter((slot) => slot.kind === "army" && slot.stamina && !cannotExplore(slot)).length;
  const word = words.hud.armiesReady(ready);
  return {
    key: "armies",
    label: words.armies,
    spoken: `${words.armies}, ${word}`,
    icon:
      slots.find((slot) => slot.kind === "army")?.icon ??
      armyFaceMeaning({ troop: TroopType.Knight, order: null, aspect: null, skin: undefined }),
    count: newsOf(slots),
    current: false,
    expanded: false,
    press,
  };
};

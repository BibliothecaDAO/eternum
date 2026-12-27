import type { HudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";

import { cannotExplore } from "../shop/held-item-press";
import type { SlotView } from "./army-view";
import type { PlaceView } from "./places";

const newsOf = (slots: readonly SlotView[]): PlaceView["count"] => {
  const waiting = slots.filter((slot) => slot.kind === "army" && slot.oathWaiting).length;
  if (waiting > 0) return { value: String(waiting), label: words.oathWaiting };
  return slots.some((slot) => slot.kind === "open" && slot.lit) ? { value: "1", label: words.deployWord } : undefined;
};

export const armiesDoor = ({ tone }: HudLook, slots: readonly SlotView[], press: () => void): PlaceView => {
  const ready = slots.filter((slot) => slot.kind === "army" && slot.stamina && !cannotExplore(slot)).length;
  const word = words.hud.armiesReady(ready);
  return {
    key: "armies",
    label: words.armies,
    spoken: `${words.armies}, ${word}`,
    icon: "knight-t1",
    reading: { word, tint: ready > 0 ? tone.good : tone.muted },
    count: newsOf(slots),
    current: false,
    expanded: false,
    press,
  };
};

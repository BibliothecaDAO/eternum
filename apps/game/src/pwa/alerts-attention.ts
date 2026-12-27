import { create } from "zustand";

import { kitOf } from "@/three/ui/ui-kit";
import type { UiLook } from "@/three/ui/ui-look";
import type { UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

export const useAlertsAttention = create<{ retry: (() => void) | null }>(() => ({ retry: null }));

export const alertsStillOn = (retry: () => void, look: UiLook): UiBox => {
  const { notice, button } = kitOf(look);
  return notice({
    tint: "bad",
    line: words.notificationAttention,
    action: button(words.retry, retry, { size: "small" }),
    urgent: true,
  });
};

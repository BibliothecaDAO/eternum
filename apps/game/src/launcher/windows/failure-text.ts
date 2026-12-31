import { windowKit } from "@/three/game-ui/window-kit";
import { text, type UiNode } from "@/three/ui/ui-node";

export const failureText = (line: string | null): UiNode | null =>
  line === null
    ? null
    : text(line, windowKit().look.type.body, windowKit().look.tone.bad, {
        align: "center",
        element: { tag: "p", attributes: { role: "alert" } },
      });

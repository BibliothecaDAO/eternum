import { APP_LOOK } from "@/three/ui/ui-look";
import { text, type UiNode } from "@/three/ui/ui-node";

export const failureText = (line: string | null): UiNode | null =>
  line === null
    ? null
    : text(line, APP_LOOK.type.body, APP_LOOK.tone.bad, {
        align: "center",
        element: { tag: "p", attributes: { role: "alert" } },
      });

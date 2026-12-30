import { TONE, TYPE } from "@/three/ui/ui-kit";
import { text, type UiNode } from "@/three/ui/ui-node";

export const failureText = (line: string | null): UiNode | null =>
  line === null
    ? null
    : text(line, TYPE.body, TONE.bad, {
        align: "center",
        element: { tag: "p", attributes: { role: "alert" } },
      });

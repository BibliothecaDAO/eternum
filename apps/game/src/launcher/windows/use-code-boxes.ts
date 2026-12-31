import { SIGN_IN_CODE_LENGTH } from "@realms-world/identity";
import { useState } from "react";

import { windowKit } from "@/three/game-ui/window-kit";
import type { UiBox } from "@/three/ui/ui-node";

export const useCodeBoxes = (onCode: (code: string) => Promise<boolean>, onTyping: () => void) => {
  const [code, setCode] = useState("");
  const type = (typed: string) => {
    onTyping();
    const digits = typed.replace(/\D/g, "").slice(0, SIGN_IN_CODE_LENGTH);
    setCode(digits);
    if (digits.length === SIGN_IN_CODE_LENGTH) void onCode(digits).then((signedIn) => signedIn || setCode(""));
  };
  return (boxes: { label: string; most: number; refused: boolean; disabled: boolean }): UiBox =>
    windowKit().codeBoxes({ ...boxes, value: code, length: SIGN_IN_CODE_LENGTH, focusWhen: "open", onType: type });
};

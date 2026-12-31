import { SIGN_IN_CODE_LENGTH } from "@realms-world/identity";

import { windowKit } from "@/three/game-ui/window-kit";
import { row, type UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import type { useEmailCode } from "@/shell/profile/email-code";
import { failureText } from "./failure-text";

export const emailCodeNodes = (entry: ReturnType<typeof useEmailCode>, width: number): UiChildren => {
  const shut = !entry.sent || entry.busy;
  return [
    windowKit().notice({
      tint: "accent",
      line: entry.sent ? `${words.wallet.codeSentTo} ${entry.email}` : words.wallet.sending,
    }),
    windowKit().codeBoxes({
      label: words.wallet.stepCode,
      value: entry.code,
      length: SIGN_IN_CODE_LENGTH,
      most: width,
      refused: entry.error !== null,
      disabled: shut,
      focusWhen: shut ? undefined : "open",
      onType: entry.type,
    }),
    failureText(entry.error),
    row([windowKit().button(words.wallet.newCode, entry.resend, { kind: "quiet", iconUrl: courtIcon("refresh") })], {
      justify: "center",
    }),
  ];
};

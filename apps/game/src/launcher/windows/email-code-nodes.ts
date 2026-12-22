import { SIGN_IN_CODE_LENGTH } from "@realms-world/identity";

import { button } from "@/three/ui/ui-kit";
import { row, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { useEmailCode } from "@/shell/profile/email-code";
import { failureText } from "./failure-text";
import { codeBoxes, notice } from "./window-kit";

export const emailCodeNodes = (entry: ReturnType<typeof useEmailCode>, width: number): UiChildren => {
  const shut = !entry.sent || entry.busy;
  return [
    notice({ tint: "accent", line: entry.sent ? `${words.wallet.codeSentTo} ${entry.email}` : words.wallet.sending }),
    codeBoxes({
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
    row([button(words.wallet.newCode, entry.resend, { kind: "quiet", iconUrl: iconUrl("refresh") })], {
      justify: "center",
    }),
  ];
};

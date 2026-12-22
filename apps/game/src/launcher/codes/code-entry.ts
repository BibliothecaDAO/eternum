import { button, notice } from "@/three/ui/ui-kit";
import { row, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { serviceFailure } from "../windows/service-failure";
import { typingField } from "../windows/window-kit";
import type { CodeEntry } from "./use-code-entry";

export const codeEntry = (label: string, entry: CodeEntry): UiChildren => {
  const canSend = entry.code.trim() !== "" && !entry.sending;
  const field = typingField({
    label,
    placeholder: words.sealCode.placeholder,
    autofill: "off",
    attributes: { autocapitalize: "characters", spellcheck: "false" },
    value: entry.code,
    error: entry.refusal,
    grow: 1,
    onType: entry.type,
    onKey: (key) => {
      if (key !== "Enter") return false;
      if (canSend) entry.apply();
      return true;
    },
  });
  const redeem = button(words.sealCode.redeem, entry.apply, {
    disabled: !canSend,
    busy: entry.sending ? words.sealCode.redeeming : undefined,
  });
  return [
    row([field, redeem], {
      gap: 8,
      align: entry.refusal === undefined ? "end" : "center",
      element: { tag: "div", attributes: { "data-code-entry": "" } },
    }),
    entry.notice && notice({ tint: "good", iconUrl: iconUrl(entry.notice.icon), line: entry.notice.line }),
    entry.retry && serviceFailure("season", entry.retry),
  ];
};

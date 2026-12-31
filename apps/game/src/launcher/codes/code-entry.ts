import { windowKit } from "@/three/game-ui/window-kit";
import { row, type UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { serviceFailure } from "../windows/service-failure";
import type { CodeEntry } from "./use-code-entry";

export const codeEntry = (label: string, entry: CodeEntry): UiChildren => {
  const canSend = entry.code.trim() !== "" && !entry.sending;
  const field = windowKit().typingField({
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
  const redeem = windowKit().button(words.sealCode.redeem, entry.apply, {
    disabled: !canSend,
    busy: entry.sending ? words.sealCode.redeeming : undefined,
  });
  return [
    row([field, redeem], {
      gap: 8,
      align: entry.refusal === undefined ? "end" : "center",
      element: { tag: "div", attributes: { "data-code-entry": "" } },
    }),
    entry.notice &&
      windowKit().notice({ tint: "good", iconUrl: courtIcon(entry.notice.icon), line: entry.notice.line }),
    entry.retry && serviceFailure("season", entry.retry),
  ];
};

import { useEffect, useState } from "react";

import { HudNotice } from "@/ui/design-system/kit/hud-elements";
import { REOPENED_WORDS } from "@/ui/design-system/kit/words";
import { type UnaskedReopen, unaskedReopen } from "@/utils/page-navigation";

export const REOPENED_NOTICE_MS = 5_000;

const REOPENED_LINES: Record<UnaskedReopen, string> = REOPENED_WORDS;

let told = false;

export const ReopenedNotice = () => {
  const [cause, setCause] = useState(() => (told ? null : unaskedReopen()));
  useEffect(() => {
    if (!cause) return;
    const goes = setTimeout(() => setCause(null), REOPENED_NOTICE_MS);
    return () => {
      clearTimeout(goes);
      told = true;
    };
  }, [cause]);
  return cause ? <HudNotice icon="refresh" line={REOPENED_LINES[cause]} /> : null;
};

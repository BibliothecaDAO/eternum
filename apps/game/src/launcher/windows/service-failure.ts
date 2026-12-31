import { useEffect } from "react";

import { kitOf, appLook } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { failureLine, type Service } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

export const useReportedFailure = (service: Service, error: unknown) =>
  useEffect(() => {
    if (error) console.error("shell_read_failed", { service, error });
  }, [error, service]);

export const serviceFailure = (service: Service, retry: (() => void) | null | undefined, look = appLook()): UiBox =>
  kitOf(look).notice({
    tint: "bad",
    line: failureLine(service),
    action: retry ? kitOf(look).button(words.tryAgain, retry) : undefined,
    urgent: true,
  });

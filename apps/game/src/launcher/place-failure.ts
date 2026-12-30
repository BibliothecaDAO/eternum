import { useEffect } from "react";

import type { PlayFacts } from "@/shell/play/play-facts";
import { button, notice } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { failureLine, type Service } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

type Failure = { service: Service; error: unknown; retry: () => void };

export interface PlaceFailure {
  line: string;
  retry: () => void;
}

const failedRead = ({ identityFailure, directory, gaps }: PlayFacts): Failure | null => {
  if (identityFailure) return { service: "identity", ...identityFailure };
  if (directory.isError) return { service: "directory", error: directory.error, retry: () => void directory.refetch() };
  return gaps.find((gap) => gap.kind === "failed") ?? null;
};

export const usePlaceFailure = (facts: PlayFacts): PlaceFailure | null => {
  const failure = failedRead(facts);
  const { service, error } = failure ?? {};
  useEffect(() => {
    if (service) console.error("shell_read_failed", { service, error });
  }, [service, error]);
  return failure && { line: failureLine(failure.service), retry: failure.retry };
};

export const failurePlate = ({ line, retry }: PlaceFailure): UiBox =>
  notice({ tint: "bad", line, action: button(words.tryAgain, retry, { size: "small" }), urgent: true });

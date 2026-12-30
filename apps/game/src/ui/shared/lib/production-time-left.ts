import { words } from "@/ui/design-system/kit/words";
import { formatDuration } from "@bibliothecadao/types";

export const productionTimeLeft = (seconds: number): string =>
  seconds === Number.POSITIVE_INFINITY ? words.noEnd : formatDuration(seconds);

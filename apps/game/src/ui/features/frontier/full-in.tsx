import { formatDuration, formatPercent } from "@bibliothecadao/types";
import { HudChip } from "@/ui/design-system/kit/hud-elements";
import { FULL_IN } from "@/ui/design-system/kit/words";

export const FullIn = ({ seconds, tone, share }: { seconds: number | undefined; tone?: "warn"; share?: number }) => (
  <HudChip tone={tone}>
    {FULL_IN} {formatDuration(seconds)}
    {share !== undefined ? ` · ${formatPercent(share)}` : ""}
  </HudChip>
);

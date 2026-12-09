import { formatDuration, formatPercent } from "@bibliothecadao/types";
import { HudChip } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

export const FullIn = ({ seconds, tone, share }: { seconds: number | undefined; tone?: "warn"; share?: number }) => (
  <HudChip tone={tone}>
    {words.fullIn} {formatDuration(seconds)}
    {share !== undefined ? ` · ${formatPercent(share)}` : ""}
  </HudChip>
);

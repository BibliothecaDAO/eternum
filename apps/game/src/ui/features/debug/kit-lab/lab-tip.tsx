import { HudCost } from "@/ui/design-system/kit/hud-elements";
import { TipLine } from "@/ui/design-system/kit/named-tips";
import type { RankedWords } from "@/ui/design-system/kit/words";

export const LabTip = ({ line, cost }: { line: RankedWords | string; cost?: RankedWords | string }) => (
  <span className="ui ui-tip" role="tooltip">
    <TipLine line={line} />
    {cost && <HudCost line={cost} />}
  </span>
);

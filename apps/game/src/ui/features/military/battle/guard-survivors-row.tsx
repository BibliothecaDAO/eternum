import { formatExact } from "@bibliothecadao/types";

import { HudCheck } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

export const GuardSurvivorsRow = ({
  count,
  checked,
  onChange,
}: {
  count: number;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <div
    data-guard-survivors
    className="modal-no-drag mt-1.5 flex items-center justify-between rounded-md border border-hud-line bg-hud-well px-3 py-2"
  >
    <label className="flex items-center gap-2 text-hud-body">
      <HudCheck checked={checked} label={words.quickAttack.guardSurvivors} onChange={onChange} />
      {words.quickAttack.guardSurvivors}
    </label>
    <span data-guard-survivors-count className="tabular-nums text-hud-strong">
      {formatExact(count)}
    </span>
  </div>
);

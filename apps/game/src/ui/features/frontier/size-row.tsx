import "./size-row.css";

import { formatExact } from "@bibliothecadao/types";
import { AmountInput, HudSlider } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

export const SizeRow = ({
  label,
  value,
  most,
  max = most,
  step = 1,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  most: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  onChange: (amount: number) => void;
}) => {
  const set = (amount: number) => onChange(Math.max(0, Math.min(amount - (amount % step), most)));
  return (
    <div className="size-row" data-disabled={disabled ? "" : undefined}>
      <button
        type="button"
        className="size-row__step"
        aria-label={words.sizeRow.fewer}
        disabled={disabled || value <= 0}
        onClick={() => set(value - step)}
      >
        −
      </button>
      <span className="size-row__track">
        <HudSlider label={label} value={value} max={most} step={step} disabled={disabled} onChange={set} />
      </span>
      <button
        type="button"
        className="size-row__step"
        aria-label={words.sizeRow.more}
        disabled={disabled || value >= most}
        onClick={() => set(value + step)}
      >
        +
      </button>
      <AmountInput label={label} value={value} max={most} disabled={disabled} onChange={set} />
      <button
        type="button"
        className="ui-pick size-row__max"
        data-tip={`${words.maximum} ${formatExact(max)}`}
        aria-pressed={value === max && max > 0}
        disabled={disabled}
        onClick={() => set(max)}
      >
        {words.sizeRow.max}
      </button>
    </div>
  );
};

import { Icon as SemanticIcon } from "@/ui/design-system/icon";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { HUD_LABEL } from "@/ui/design-system/atoms/hud-typography";
import type { StructureAction } from "./use-structure-actions";

export const ActionTile = ({ action }: { action: StructureAction }) => {
  const { label, active, refusal, onClick } = action;
  return (
    <button
      type="button"
      data-popover-anchor={action.id}
      aria-label={label}
      aria-pressed={active}
      disabled={refusal !== null}
      title={refusal ?? undefined}
      onClick={onClick}
      className={cn(
        "ui-pick relative flex min-w-0 flex-col items-center transition disabled:cursor-not-allowed disabled:opacity-50",
        "min-h-11 flex-1 justify-center gap-1 rounded-lg px-1 py-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold active:bg-gold/15",
      )}
    >
      <SemanticIcon name={action.id} alt="" className="h-6 w-6 object-contain" />
      <span className={cn(HUD_LABEL, "max-w-full truncate text-[11px] normal-case tracking-normal")}>{label}</span>
    </button>
  );
};

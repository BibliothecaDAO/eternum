import { HudBubble, HudNotice } from "@/ui/design-system/kit/hud-elements";
import {
  type StructureAction,
  useStructureActions,
} from "@/ui/features/world/containers/left-facets/use-structure-actions";
import { ORDER_KEYS } from "./hud-keys";
import { words } from "@/ui/design-system/kit/words";

export const ActionBubbles = () => {
  const actions = useStructureActions();
  if (!actions) return null;
  const refusal = actions[0]?.refusal ?? null;
  return (
    <div className="pointer-events-none flex flex-col items-center gap-2">
      {refusal && <HudNotice line={refusal} />}
      <nav aria-label={words.hud.structureActions} className="pointer-events-auto flex items-start gap-3">
        {actions.map((action) => (
          <ActionBubble key={action.id} action={action} />
        ))}
      </nav>
    </div>
  );
};

const ActionBubble = ({ action }: { action: StructureAction }) => (
  <HudBubble
    icon={action.id}
    word={action.label}
    pressed={action.active}
    disabled={action.refusal !== null}
    aria-label={action.label}
    aria-keyshortcuts={ORDER_KEYS[action.id]}
    data-popover-anchor={action.id}
    data-tip={action.refusal ?? undefined}
    onClick={action.onClick}
  />
);

import { HudIconButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

export const DestroyBuildingButton = ({ busy, onDestroy }: { busy: boolean; onDestroy: () => void }) => (
  <HudIconButton
    kind="danger"
    icon="trash"
    label={words.buildingPanel.delete}
    title={words.buildingPanel.delete}
    size="sm"
    onClick={onDestroy}
    disabled={busy}
  />
);

import { StructureType, structureName } from "@bibliothecadao/types";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { MAP_VIEW, TOP_BAR_WORDS, WORLD } from "@/ui/design-system/kit/words";
import { HudPill, HudTabs } from "@/ui/design-system/kit/hud-elements";

interface MapViewControlsProps {
  compact: boolean;
  isLocalView: boolean;
  canOpenLocal: boolean;
  onNavigate: (world: boolean) => void;
}

export function MapViewControls({ compact, isLocalView, canOpenLocal, onNavigate }: MapViewControlsProps) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <MapViewSwitch compact={compact} isLocalView={isLocalView} canOpenLocal={canOpenLocal} onNavigate={onNavigate} />
    </div>
  );
}

const MapViewSwitch = ({
  compact,
  isLocalView,
  canOpenLocal,
  onNavigate,
}: {
  compact: boolean;
  isLocalView: boolean;
  canOpenLocal: boolean;
  onNavigate: (world: boolean) => void;
}) => (
  <HudPill label={MAP_VIEW} role="group" className={cn("pointer-events-auto", compact ? "px-1" : "px-2")}>
    {[
      <HudTabs
        key="view"
        tabs={[
          {
            key: "realm",
            label: structureName(StructureType.Realm),
            ariaLabel: structureName(StructureType.Realm),
            disabled: !canOpenLocal,
            title: canOpenLocal ? undefined : TOP_BAR_WORDS.selectStructureFirst,
          },
          { key: "world", label: WORLD, ariaLabel: WORLD },
        ]}
        size="sm"
        value={isLocalView ? "realm" : "world"}
        onChange={(view) => onNavigate(view === "world")}
      />,
    ]}
  </HudPill>
);

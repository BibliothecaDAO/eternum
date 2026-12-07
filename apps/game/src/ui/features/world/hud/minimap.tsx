import { HexMinimap } from "@/ui/features/world/components/bottom-right-panel/hex-minimap";
import { useMinimapReading } from "@/ui/features/world/components/bottom-right-panel";
import { HudIconButton, HudMinimapFrame } from "@/ui/design-system/kit/hud-elements";
import { MINIMAP_WORDS } from "@/ui/design-system/kit/words";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { useQuery } from "@/hooks/helpers/use-query";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";

/**
 * The HUD's minimap: a HUD panel with no title, the map alone in a square, each occupant's badge filling its hex,
 * following the camera and its zoom. Drag it to move the camera. Short of room, the panel gives way and the map fills
 * the smaller one. It is the world map's: the realm view, whose camera is not on the world, has none.
 */
export const HudMinimap = ({ className }: { className?: string }) => {
  const shown = useWorldAppearanceStore((state) => state.minimap);
  if (!useQuery().isMapView) return null;
  return shown ? <WorldMinimap className={className} /> : <ShowMinimap />;
};

const WorldMinimap = ({ className }: { className?: string }) => {
  const { tiles, isLoading, cameraTargetHex, selectedHex } = useMinimapReading();
  const setMinimap = useWorldAppearanceStore((state) => state.setMinimap);
  return (
    <HudMinimapFrame
      loading={isLoading}
      className={cn("aspect-square overflow-hidden", className)}
      corner={<HudIconButton icon="close" size="sm" label={MINIMAP_WORDS.hide} onClick={() => setMinimap(false)} />}
    >
      <HexMinimap look="badges" tiles={tiles} selectedHex={selectedHex} cameraTargetHex={cameraTargetHex} />
    </HudMinimapFrame>
  );
};

const ShowMinimap = () => {
  const setMinimap = useWorldAppearanceStore((state) => state.setMinimap);
  return (
    <div className="pointer-events-auto mt-auto self-start">
      <HudIconButton icon="map" label={MINIMAP_WORDS.show} onClick={() => setMinimap(true)} />
    </div>
  );
};

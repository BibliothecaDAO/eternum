import { useQuery } from "@/hooks/helpers/use-query";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useWorldSpatialTiles } from "@/hooks/use-world-spatial-tiles";
import type { TileSpatialRenderable } from "@bibliothecadao/eternum/game-sync";
import { TileOccupier, layerName } from "@bibliothecadao/types";
import { useMemo } from "react";

import { reachMark } from "../depth-art";

import { useFrameSheet } from "../use-frame-sheet";
import { kitOf } from "@/three/ui/ui-kit";
import { image, row } from "@/three/ui/ui-node";
import { windowsOf } from "@/three/ui/ui-window";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

/** The selected loose map object; its card is mounted by Frontier on both HUD layouts. */
export const useSelectedTileObject = (): { kind: "spire"; tile: TileSpatialRenderable } | null => {
  const { isMapView } = useQuery();
  const selectedHex = useUIStore((state) => state.selectedHex);
  const hexes = useMemo(() => (selectedHex ? [selectedHex] : []), [selectedHex]);
  const [tile] = useWorldSpatialTiles(hexes);
  if (!isMapView || !tile) return null;
  if (tile.occupierType === TileOccupier.Spire) return { kind: "spire", tile };
  return null;
};

export const SpireCard = ({ onClose }: { onClose: () => void }) => {
  const mapLayer = useUIStore((state) => state.mapLayer);
  const setMapLayer = useUIStore((state) => state.setMapLayer);
  useFrameSheet({
    label: words.spireWord,
    close: onClose,
    build: ({ look, width, height }) =>
      windowsOf(look).frame({
        title: words.spireWord,
        closing: { label: words.close, iconUrl: iconUrl("close"), close: onClose },
        width,
        maxHeight: height,
        attributes: { "data-kit-sheet": "" },
        body: [row([image(iconUrl(reachMark(1), 128), PORTAL)], { justify: "center" })],
        actions: [
          kitOf(look).button(
            mapLayer ? words.spireLook.lookAt(layerName(0)) : words.spireLook.lookBelow(layerName(0)),
            () => setMapLayer(!mapLayer),
            { kind: "primary" },
          ),
        ],
      }),
  });
  return null;
};

const PORTAL = 96;

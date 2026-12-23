import type { HudLook } from "@/three/ui/hud-look";
import { GROUND_LINE, groundTint, ownerTint } from "@/three/ui/map-tints";
import { kitOf } from "@/three/ui/ui-kit";
import { APP_LOOK } from "@/three/ui/ui-look";
import { row, stack, type UiBox, type UiElement, type UiMove } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { markerEmblem, markerShape, markerSide } from "@/ui/design-system/marker-owner";
import type { MinimapMarker } from "@/ui/features/world/components/bottom-right-panel/minimap-markers";
import { type DrawnTile, HEX_SIZE, LOOKS } from "@/ui/features/world/components/bottom-right-panel/minimap-plan";

import { HUD_PART } from "./frame-marks";

const ROOM = 0;
const GROUND_LINE_WIDTH = 0.6;

interface MinimapView {
  tiles: readonly DrawnTile[];
  markerOf: (tile: DrawnTile["tile"]) => MinimapMarker | null;
  move: (across: number) => UiMove;
  drag: NonNullable<UiElement["drag"]>;
  wheel: NonNullable<UiElement["wheel"]>;
  hide: () => void;
}

export const minimapInside = (width: number): number => width - (APP_LOOK.frame.card.edge + ROOM) * 2;

export const minimapCard = (look: HudLook, view: MinimapView, width: number): UiBox => {
  const { panel, iconButton } = kitOf(look);
  const inside = minimapInside(width);
  const map = stack(mapNodes(look, view), {
    width: inside,
    height: inside,
    view: () => view.move(inside),
    clipped: true,
    element: { tag: "div", drag: view.drag, wheel: view.wheel },
  });
  const hide = iconButton(words.minimap.hide, iconUrl("close"), view.hide, { size: "small" });
  return panel({
    face: "panel",
    section: true,
    width,
    height: width,
    pad: [ROOM, ROOM, ROOM, ROOM],
    label: words.hud.minimap,
    attributes: HUD_PART,
    body: [
      stack([panel({ face: "well", body: [map] }), row([hide], { width: inside, justify: "end", pad: [6, 6, 0, 0] })]),
    ],
  });
};

const mapNodes = (look: HudLook, { tiles, markerOf }: MinimapView): UiBox[] => {
  const { hexagon, mapMark } = kitOf(look);
  const ground = tiles.map(({ tile, pixel }) =>
    hexagon({
      at: [pixel.x, pixel.y],
      radius: HEX_SIZE,
      fill: groundTint(tile.biome, LOOKS.badges.terrainOpacity),
      line: GROUND_LINE,
      lineWidth: GROUND_LINE_WIDTH,
    }),
  );
  const marks = tiles.flatMap(({ tile, pixel }) => {
    const marker = markerOf(tile);
    if (!marker) return [];
    return mapMark({
      at: [pixel.x, pixel.y],
      radius: HEX_SIZE,
      iconUrl: iconUrl(marker.name),
      emblem: markerEmblem(marker.name),
      tint: ownerTint(markerSide(marker.owner)),
      shape: markerShape(marker.owner),
      value: marker.value,
      dashed: marker.undefended,
    });
  });
  return [...ground, ...marks];
};

export const minimapOpener = (look: HudLook, show: () => void): UiBox =>
  kitOf(look).iconButton(words.minimap.show, iconUrl("map"), show);

import { HUD_SEATS } from "@/three/game-ui/hud-stage-view";
import { readCameraView } from "@/three/scenes/worldmap-camera-view";
import type { HudLook } from "@/three/ui/hud-look";
import {
  DEEP_GROUND,
  GROUND_LINE,
  UNEXPLORED_GROUND,
  UNEXPLORED_LINE,
  groundTint,
  ownerTint,
} from "@/three/ui/map-tints";
import { kitOf } from "@/three/ui/ui-kit";
import { stack, type UiBox, type UiElement } from "@/three/ui/ui-node";
import { iconDefinition, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { markerShape, markerSide } from "@/ui/design-system/marker-owner";
import { HEX_SIZE } from "@/ui/features/world/components/bottom-right-panel/minimap-plan";
import { HUD_PART } from "./frame-marks";
import type { MinimapLayout } from "./minimap-layout";

interface MinimapView {
  layout: MinimapLayout;
  press: (sign: MinimapLayout["signs"][number]) => void;
  drag: NonNullable<UiElement["drag"]>;
  wheel: NonNullable<UiElement["wheel"]>;
}

const CENTER = HUD_SEATS.hex.radius;
const SIZE = CENTER * 2;
const sunlight = (x: number, y: number) => {
  const distance = readCameraView()?.screenReach?.(x / HEX_SIZE, y / HEX_SIZE);
  if (distance === undefined) return 1;
  return 1 - 0.52 * Math.min(1, Math.max(0, (distance - 0.9) / 0.3));
};

export const minimapCard = (look: HudLook, { layout, press, drag, wheel }: MinimapView): UiBox => {
  const { hexagon, mapMark } = kitOf(look);
  const { radius, signs, terrain, zoom } = layout;
  const land = terrain.map(({ tile, target, at, fade }) =>
    stack(
      [
        hexagon({
          at: [CENTER + at.x, CENTER + at.y],
          radius: HEX_SIZE * zoom,
          fill: !tile ? UNEXPLORED_GROUND : layout.deep ? DEEP_GROUND : groundTint(tile.biome, 0.95),
          line: tile ? (layout.deep ? UNEXPLORED_GROUND : GROUND_LINE) : UNEXPLORED_LINE,
          lineWidth: 0.65,
        }),
      ],
      {
        width: SIZE,
        height: SIZE,
        untouched: true,
        view: () => ({ x: 0, y: 0, scale: 1, strength: fade * sunlight(target.x, target.y) }),
      },
    ),
  );
  const badges = signs.map((sign) => {
    const { marker, at, tile } = sign;
    return mapMark({
      key: tile.col + "," + tile.row,
      at: [CENTER + at.x, CENTER + at.y],
      radius,
      iconUrl: iconUrl(marker.name),
      emblem: { size: 22, y: -11 },
      tint: ownerTint(markerSide(marker.owner)),
      shape: markerShape(marker.owner),
      value: marker.value,
      dashed: marker.undefended,
      action: { label: iconDefinition(marker.name).label, press: () => press(sign) },
    });
  });
  return stack([...land, ...badges], {
    width: SIZE,
    height: SIZE,
    element: { tag: "section", label: words.hud.minimap, attributes: HUD_PART, drag, wheel },
  });
};

import { DEEP_DEPTH } from "@bibliothecadao/eternum";
import type { HudLook } from "@/three/ui/hud-look";
import {
  GROUND_LINE,
  DARK_GROUND,
  DARK_MIST,
  DARK_LINE,
  RING_LINE,
  RING_FILL,
  UNEXPLORED_GROUND,
  UNEXPLORED_LINE,
  groundTint,
  ownerTint,
} from "@/three/ui/map-tints";
import { kitOf } from "@/three/ui/ui-kit";
import { stack, type UiBox, type UiElement } from "@/three/ui/ui-node";
import { iconDefinition } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { markerShape, markerSide } from "@/ui/design-system/marker-owner";
import { HEX_SIZE } from "@/ui/features/world/components/bottom-right-panel/minimap-plan";
import { HUD_PART } from "./frame-marks";
import { type MinimapLayout, RADIUS as CENTER } from "./minimap-layout";
import { compactMarkUrl } from "./silhouettes";

interface MinimapView {
  layout: MinimapLayout;
  press: (sign: MinimapLayout["signs"][number]) => void;
  drag: NonNullable<UiElement["drag"]>;
  wheel: NonNullable<UiElement["wheel"]>;
}

const SIZE = CENTER * 2;
export const minimapCard = (look: HudLook, { layout, press, drag, wheel }: MinimapView): UiBox => {
  const { hexagon, mapMark } = kitOf(look);
  const { radius, signs, terrain, zoom } = layout;
  const land = terrain.map(({ tile, at, dark }) =>
    stack(
      [
        hexagon({
          at: [CENTER + at.x, CENTER + at.y],
          radius: HEX_SIZE * zoom,
          fill:
            dark === "covered"
              ? tile
                ? DARK_GROUND
                : DARK_MIST
              : tile
                ? groundTint(layout.layer, tile, layout, dark === "open" ? 0.6 : 0.95)
                : UNEXPLORED_GROUND,
          line: dark
            ? DARK_LINE
            : tile
              ? layout.layer === DEEP_DEPTH
                ? UNEXPLORED_GROUND
                : GROUND_LINE
              : UNEXPLORED_LINE,
          lineWidth: 0.65,
        }),
      ],
      {
        width: SIZE,
        height: SIZE,
        untouched: true,
      },
    ),
  );
  const rings = layout.rings.map(({ at, from, to }) => {
    const width = 1.6;
    const x = Math.min(from.x, to.x) - width / 2;
    const y = Math.min(from.y, to.y) - width / 2;
    return stack(
      [
        hexagon({
          at: [at.x - x, at.y - y],
          radius: HEX_SIZE * zoom,
          fill: RING_FILL,
          line: RING_LINE,
          lineWidth: width,
        }),
      ],
      {
        offset: [CENTER + x, CENTER + y],
        width: Math.abs(to.x - from.x) + width,
        height: Math.abs(to.y - from.y) + width,
        clipped: true,
        untouched: true,
      },
    );
  });
  const badges = signs.map((sign) => {
    const { marker, at, tile } = sign;
    return mapMark({
      key: tile.col + "," + tile.row,
      at: [CENTER + at.x, CENTER + at.y],
      radius,
      iconUrl: compactMarkUrl(marker.name),
      emblem: { size: 22, y: -11 },
      tint: ownerTint(markerSide(marker.owner)),
      shape: markerShape(marker.owner),
      dashed: marker.undefended,
      action: { label: iconDefinition(marker.name).label, press: () => press(sign) },
    });
  });
  const backing = hexagon({
    at: [CENTER, CENTER],
    radius: CENTER - 1,
    fill: look.tone.ground,
    line: look.tone.gold,
    lineWidth: 2,
  });
  return stack([backing, ...land, ...rings, ...badges], {
    key: "minimap",
    width: SIZE,
    height: SIZE,
    element: { tag: "section", label: words.hud.minimap, attributes: HUD_PART, drag, wheel },
  });
};

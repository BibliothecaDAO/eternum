import type { HudLook } from "@/three/ui/hud-look";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiNode } from "@/three/ui/ui-node";
import { kitOf } from "@/three/ui/ui-kit";
import { windowsOf } from "@/three/ui/ui-window";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { caps } from "./frame-marks";

export interface MenuTile {
  icon: IconMeaning;
  label: string;
  badge?: { count: string; label: string };
  dot?: string;
  open: { press: () => void } | { href: string };
}

interface MenuArea {
  width: number;
  height: number;
  tablet: boolean;
}

const PHONE_TILE = { gap: 8, height: 90, columns: 3 } as const;
const TABLET_TILE = { gap: 12, height: 112, leastWidth: 110 } as const;
const ICON_SIZE = 40;
const MENU_TILE = { "data-menu-tile": "" } as const;

export const menuPage = (tiles: readonly MenuTile[], close: () => void, look: HudLook, area: MenuArea): UiBox => {
  const [, right, , left] = look.panel.bodyPad;
  const { gap, height, width } = tileSize(area.width - left - right, area.tablet);
  const frame = windowsOf(look).frame({
    title: words.menu,
    iconUrl: iconUrl("menu"),
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width: area.width,
    maxHeight: area.height,
    body: [
      row(
        tiles.map((tile) => menuTile(tile, look, width, height)),
        { gap, wrap: true, justify: area.tablet ? "start" : "center" },
      ),
    ],
  });
  return { ...frame, element: { ...frame.element!, layer: { modal: false, close } } };
};

const tileSize = (width: number, tablet: boolean) => {
  if (!tablet) {
    const { gap, height, columns } = PHONE_TILE;
    return { gap, height, width: Math.floor((width - gap * (columns - 1)) / columns) };
  }
  const { gap, height, leastWidth } = TABLET_TILE;
  const columns = Math.max(1, Math.floor((width + gap) / (leastWidth + gap)));
  return { gap, height, width: Math.floor((width - gap * (columns - 1)) / columns) };
};

const menuTile = (tile: MenuTile, look: HudLook, width: number, height: number): UiNode => {
  const { badge, plate } = kitOf(look);
  const face = column([image(iconUrl(tile.icon), ICON_SIZE), text(caps(tile.label), look.type.caps, look.tone.ink)], {
    gap: 8,
    align: "center",
  });
  return plate(
    stack(
      [
        stack([face], { width, height, align: "center", justify: "center" }),
        tile.dot && { ...badge({ label: tile.dot }), offset: [width - 20, 12] as const },
        tile.badge &&
          row([badge({ word: tile.badge.count, label: tile.badge.label, tint: "good", size: "large" })], {
            width,
            pad: [8, 8, 0, 0],
            justify: "end",
          }),
      ],
      { key: tile.label, width, height, element: tileElement(tile) },
    ),
    { face: "well", corner: "panel" },
  );
};

const tileElement = ({ label, open }: MenuTile): UiElement =>
  "href" in open
    ? { tag: "a", label, href: open.href, attributes: { ...MENU_TILE, target: "_blank", rel: "noopener noreferrer" } }
    : { tag: "button", label, press: open.press, attributes: MENU_TILE };

import type { HudLook } from "@/three/ui/hud-look";
import { column, image, row, stack, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { kitOf } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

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

const PHONE_TILE = { gap: 8, height: 90, leastHeight: 56, columns: 3 } as const;
const TABLET_TILE = { gap: 12, height: 112, leastHeight: 72, leastWidth: 110 } as const;
const LIST = { row: 44, icon: 28, pad: 8 } as const;
const TILE_FACES = { tall: { icon: 40, gap: 8 }, low: { icon: 28, gap: 2 } } as const;
const TALL_TILE = 72;
const MENU_TILE = { "data-menu-tile": "" } as const;

export const menuPage = (tiles: readonly MenuTile[], close: () => void, look: HudLook, area: MenuArea): UiBox => {
  const [, right, , left] = look.window.bodyPad;
  const { gap, height, leastHeight, width, columns } = tileSize(area.width - left - right, area.tablet);
  const frameWith = (tileHeight: number, maxHeight: number) =>
    kitOf(look).frame({
      title: words.menu,
      iconUrl: iconUrl("menu"),
      closing: { label: words.close, iconUrl: iconUrl("close"), close },
      width: area.width,
      maxHeight,
      body: [
        row(
          tiles.map((tile) => menuTile(tile, look, width, tileHeight)),
          { gap, wrap: true, justify: area.tablet ? "start" : "center" },
        ),
      ],
    });
  const over = Math.max(0, heightWithin(frameWith(height, Infinity), area.width) - area.height);
  const lower = Math.ceil(over / Math.ceil(tiles.length / columns));
  const frame = frameWith(Math.max(leastHeight, height - lower), area.height);
  return { ...frame, element: { ...frame.element!, layer: { modal: false, close } } };
};

export const MENU_LIST_WIDTH = 232;

export const menuList = (tiles: readonly MenuTile[], close: () => void, look: HudLook): UiBox => {
  const { panel, ruled } = kitOf(look);
  const [first, ...rest] = tiles.map((tile) => menuRow(tile, look));
  const list = panel({
    face: "block",
    width: MENU_LIST_WIDTH,
    pad: [LIST.pad, LIST.pad, LIST.pad, LIST.pad],
    body: [column([first, ...ruled(rest)])],
  });
  return {
    ...list,
    element: { tag: "section", label: words.menu, layer: { modal: false, close, closesOutside: true } },
  };
};

const menuRow = (tile: MenuTile, look: HudLook): UiNode => {
  const { badge, panel } = kitOf(look);
  const news = tile.badge
    ? badge({ word: tile.badge.count, label: tile.badge.label, face: "news" })
    : tile.dot && badge({ label: tile.dot });
  return panel({
    face: "bare",
    key: tile.label,
    label: tile.label,
    ...opened(tile),
    body: [
      row(
        [
          image(iconUrl(tile.icon), LIST.icon),
          text(tile.label, look.type.strong, look.tone.ink, { grow: 1, lines: 1 }),
          news,
        ],
        { height: LIST.row, gap: 12, pad: [0, 12, 0, 12], align: "center" },
      ),
    ],
  });
};

const tileSize = (width: number, tablet: boolean) => {
  if (!tablet) {
    const { gap, columns } = PHONE_TILE;
    return { ...PHONE_TILE, width: Math.floor((width - gap * (columns - 1)) / columns) };
  }
  const { gap, leastWidth } = TABLET_TILE;
  const columns = Math.max(1, Math.floor((width + gap) / (leastWidth + gap)));
  return { ...TABLET_TILE, columns, width: Math.floor((width - gap * (columns - 1)) / columns) };
};

const menuTile = (tile: MenuTile, look: HudLook, width: number, height: number): UiNode => {
  const { badge, panel } = kitOf(look);
  const { icon, gap } = TILE_FACES[height < TALL_TILE ? "low" : "tall"];
  const face = column([image(iconUrl(tile.icon), icon), text(tile.label, look.type.tile, look.tone.ink)], {
    gap,
    align: "center",
  });
  return panel({
    face: "quiet",
    key: tile.label,
    label: tile.label,
    ...opened(tile),
    body: [
      stack(
        [
          stack([face], { width, height, align: "center", justify: "center" }),
          tile.dot && { ...badge({ label: tile.dot }), offset: [width - 20, 12] as const },
          tile.badge &&
            row([badge({ word: tile.badge.count, label: tile.badge.label, face: "news" })], {
              width,
              pad: [8, 8, 0, 0],
              justify: "end",
            }),
        ],
        { width, height },
      ),
    ],
  });
};

const opened = ({ open }: MenuTile) =>
  "href" in open
    ? { href: open.href, attributes: { ...MENU_TILE, target: "_blank", rel: "noopener noreferrer" } }
    : { press: open.press, attributes: MENU_TILE };

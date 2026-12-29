import { sharedWords } from "@bibliothecadao/types";
import type { HudLook } from "@/three/ui/hud-look";
import { chevronOf } from "@/three/ui/parts/chevron";
import { kitOf } from "@/three/ui/ui-kit";
import { image, row, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

export interface MenuTile {
  label: string;
  badge?: { count: string; label: string };
  open: { press: () => void } | { href: string };
}

export const MENU_LIST_WIDTH = 300;

export const menuPage = (
  tiles: readonly MenuTile[],
  close: () => void,
  look: HudLook,
  width: number,
  maxHeight: number,
  desktop: boolean,
): UiBox => {
  const { frame, ruled, panel, badge } = kitOf(look);
  const next = chevronOf(look);
  const entries = tiles.map(({ label, open, badge: news }) => {
    const external = "href" in open;
    return panel({
      face: "bare",
      key: label,
      label,
      ...open,
      attributes: { "data-menu-tile": "", ...(external && { target: "_blank", rel: "noopener noreferrer" }) },
      body: [
        row(
          [
            text(label, look.type.strong, look.tone.gold, { shrink: true, lines: 1 }),
            news && badge({ word: news.count, label: news.label }),
            external ? image(iconUrl("external-link"), 18) : next("right"),
          ],
          { height: 44, gap: 6, align: "center", justify: "center" },
        ),
      ],
    });
  });
  const [first, ...rest] = entries;
  return frame({
    title: words.menu,
    banner: { eyebrow: sharedWords.gameModeNames[look.mode] },
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight,
    layer: { modal: false, close, closesOutside: desktop },
    body: [first, ...ruled(rest)],
  });
};

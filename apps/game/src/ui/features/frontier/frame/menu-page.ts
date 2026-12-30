import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { image, row, text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { placeMarks } from "./places";

export interface MenuTile {
  key: "research" | "season" | "shop" | "settings";
  label: string;
  badge?: { count: string; label: string };
  press: () => void;
}

export const menuPage = (
  {
    tiles,
    close,
  }: {
    tiles: readonly MenuTile[];
    close: () => void;
  },
  look: HudLook,
  { width, height }: { width: number; height: number },
): UiBox => {
  const { frame, panel } = kitOf(look);
  const entries = tiles.map(({ label, key, press, badge: news }) =>
    panel({
      face: "bare",
      key,
      label,
      press,
      attributes: { "data-menu-tile": "" },
      grow: 1,
      width: 0,
      align: "center",
      gap: 4,
      badge: news && { word: news.count, label: news.label },
      body: [
        image(placeMarks[key], 28),
        text(label, look.type.labelStrong, news ? look.tone.gold : look.tone.ink, { align: "center", lines: 2 }),
      ],
    }),
  );
  return frame({
    title: words.menu,
    closing: { label: words.close, close },
    width,
    maxHeight: height,
    layer: { modal: false, close, closesOutside: false },
    body: [row(entries, { gap: 4 })],
  });
};

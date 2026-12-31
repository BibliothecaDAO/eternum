import type { HudLook } from "@/three/ui/hud-look";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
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
  const { panel, badge, iconButton } = kitOf(look);
  const entries = tiles.map(({ label, key, press, badge: news }) =>
    panel({
      face: "bare",
      key,
      label,
      press,
      attributes: { "data-menu-tile": "" },
      grow: 1,
      align: "center",
      gap: 4,
      body: [
        row([image(placeMarks[key], 28), news && badge({ word: news.count, label: news.label })], {
          gap: 2,
          align: "center",
        }),
        text(label, look.type.labelStrong, news ? look.tone.gold : look.tone.ink, {
          align: "center",
          lines: 2,
          leastSize: 11,
        }),
      ],
    }),
  );
  return panel({
    face: "pane",
    section: true,
    label: words.menu,
    pad: [12, 4, 12, 4],
    width,
    maxHeight: height,
    layer: { modal: false, close, closesOutside: true },
    body: [
      row([...entries, iconButton(words.close, courtIcon("close"), close, { kind: "close" })], {
        gap: 2,
        align: "center",
      }),
    ],
  });
};

import { sharedWords } from "@bibliothecadao/types";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { image, row, text, type UiBox } from "@/three/ui/ui-node";
import { menuCompassUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { placeMarks } from "./places";

export interface MenuTile {
  key: "research" | "season" | "shop" | "feed" | "achievements" | "settings";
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
  const { frame, ruled, panel, badge, turnSign } = kitOf(look);
  const entries = tiles.map(({ label, key, press, badge: news }) =>
    panel({
      face: "bare",
      key,
      label,
      press,
      attributes: { "data-menu-tile": "" },
      body: [
        row(
          [
            image(placeMarks[key], 28),
            text(label, look.type.strong, news ? look.tone.gold : look.tone.ink, { grow: 1, shrink: true, lines: 1 }),
            news && badge({ word: news.count, label: news.label }),
            turnSign("right", look.tone.gold),
          ],
          { height: 48, gap: 12, align: "center" },
        ),
      ],
    }),
  );
  const [first, ...rest] = entries;
  return frame({
    title: words.menu,
    banner: { eyebrow: sharedWords.gameModeNames[look.mode], artUrl: menuCompassUrl },
    closing: { label: words.close, close },
    width,
    maxHeight: height,
    layer: { modal: false, close, closesOutside: false },
    body: [first, ...ruled(rest)],
  });
};

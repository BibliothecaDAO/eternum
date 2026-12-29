import { sharedWords } from "@bibliothecadao/types";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { image, row, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl, menuCompassUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { guideLink } from "@/ui/modules/leave-game-links";

export interface MenuTile {
  icon: IconMeaning;
  label: string;
  badge?: { count: string; label: string };
  press: () => void;
}

export const MENU_LIST_WIDTH = 300;

export const menuPage = (
  {
    tiles,
    guide,
    leave,
    close,
  }: {
    tiles: readonly MenuTile[];
    guide: ReturnType<typeof guideLink>;
    leave: () => void;
    close: () => void;
  },
  look: HudLook,
  { width, height, desktop }: { width: number; height: number; desktop: boolean },
): UiBox => {
  const { frame, ruled, panel, badge, turnSign } = kitOf(look);
  const entries = tiles.map(({ label, icon, press, badge: news }) =>
    panel({
      face: "bare",
      key: label,
      label,
      press,
      attributes: { "data-menu-tile": "" },
      body: [
        row(
          [
            image(iconUrl(icon, 128), 34),
            text(label, look.type.strong, news ? look.tone.gold : look.tone.ink, { grow: 1, shrink: true, lines: 1 }),
            news && badge({ word: news.count, label: news.label }),
            turnSign("right", look.tone.gold),
          ],
          { height: 48, gap: 12, align: "center" },
        ),
      ],
    }),
  );
  const foot = (label: string, icon: IconMeaning) =>
    row([image(iconUrl(icon), 18), text(label, look.type.strong, look.tone.ink, { lines: 1, shrink: true })], {
      height: 44,
      gap: 6,
      align: "center",
      justify: "center",
    });
  const [first, ...rest] = entries;
  return frame({
    title: words.menu,
    banner: { eyebrow: sharedWords.gameModeNames[look.mode], artUrl: menuCompassUrl },
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    layer: { modal: false, close, closesOutside: desktop },
    body: [first, ...ruled(rest)],
    actions: [
      row(
        [
          panel({
            face: "quiet",
            grow: 4,
            label: guide.title,
            href: guide.href,
            attributes: { target: "_blank", rel: "noopener noreferrer" },
            body: [foot(guide.title, "external-link")],
          }),
          panel({
            face: "quiet",
            grow: 5,
            label: words.settings.leaveGame,
            press: leave,
            body: [foot(words.settings.leaveGame, "exit")],
          }),
        ],
        { gap: 8 },
      ),
    ],
  });
};

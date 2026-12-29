import type { HudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { guideLink, useHowToPlay } from "@/ui/modules/leave-game-links";
import { formatAmount } from "@bibliothecadao/types";
import { useNavigate } from "react-router-dom";

import type { HudSurface } from "../hud/frontier-nav";
import { type HudNavForm, useHudPlaces } from "../hud/hud-places";
import { menuPage, type MenuTile } from "./menu-page";

interface MenuInput {
  form: HudNavForm;
  openSurface: (surface: HudSurface | null) => void;
  feedUnread: number;
  researchReady?: boolean;
  shop: boolean;
  achievements: boolean;
  newSteps: number;
  remind: boolean;
}

type MenuDrawing = (look: HudLook, width: number, height: number) => UiNode;

export const useMenuView = ({
  form,
  openSurface,
  feedUnread,
  researchReady,
  shop,
  achievements,
  newSteps,
  remind,
}: MenuInput): MenuDrawing => {
  const navigate = useNavigate();
  const guide = guideLink(useHowToPlay());
  const opens = (surface: HudSurface) => ({ press: () => openSurface(surface) });
  const places = useHudPlaces({ researchReady, feedUnread, chatUnread: 0 });
  const shortcuts = places.flatMap(({ key, label, count, countLabel = label }): MenuTile[] =>
    key === "chat"
      ? []
      : [
          {
            label,
            badge: count === undefined ? undefined : { count: formatAmount(count), label: countLabel },
            open: opens(key),
          },
        ],
  );
  const reached: MenuTile = {
    label: words.achievements.title,
    badge: newSteps > 0 ? { count: formatAmount(newSteps), label: words.achievements.newSteps(newSteps) } : undefined,
    open: opens("achievements"),
  };
  const tiles: readonly MenuTile[] = [
    ...shortcuts,
    { label: words.todayWord, open: opens("today") },
    ...(achievements ? [reached] : []),
    ...(shop ? [{ label: words.shop.title, open: opens("shop") }] : []),
    {
      label: words.settingsWord,
      badge: remind ? { count: formatAmount(1), label: words.alertSettings.reminder } : undefined,
      open: opens("settings"),
    },
    { label: guide.title, open: { href: guide.href } },
    { label: words.settings.leaveGame, open: { press: () => navigate("/") } },
  ];
  return (look, width, height) => menuPage(tiles, () => openSurface(null), look, width, height, form === "desktop");
};

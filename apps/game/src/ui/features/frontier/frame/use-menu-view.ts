import type { HudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { guideLink, useHowToPlay } from "@/ui/modules/leave-game-links";
import { formatAmount } from "@bibliothecadao/types";
import { useNavigate } from "react-router-dom";

import type { HudSurface } from "../hud/frontier-nav";
import { FEED_PLACE, type HudNavForm } from "../hud/hud-places";
import { menuList, menuPage, type MenuTile } from "./menu-page";

interface MenuInput {
  form: HudNavForm;
  openSurface: (surface: HudSurface | null) => void;
  feedUnread: number;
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
  shop,
  achievements,
  newSteps,
  remind,
}: MenuInput): MenuDrawing => {
  const navigate = useNavigate();
  const guide = guideLink(useHowToPlay());
  const opens = (surface: HudSurface) => ({ press: () => openSurface(surface) });
  const feed: MenuTile = {
    icon: FEED_PLACE.icon,
    label: FEED_PLACE.label,
    badge: feedUnread > 0 ? { count: formatAmount(feedUnread), label: words.unreadFeedEvents(feedUnread) } : undefined,
    open: opens("feed"),
  };
  const desktop = form === "desktop";
  const reached: MenuTile = {
    icon: "star",
    label: words.achievements.title,
    badge:
      desktop && newSteps > 0
        ? { count: formatAmount(newSteps), label: words.achievements.newSteps(newSteps) }
        : undefined,
    open: opens("achievements"),
  };
  const leave = desktop ? words.settings.leaveGame : words.exit;
  const tiles: readonly MenuTile[] = [
    ...(form === "tablet" ? [] : [feed]),
    ...(desktop ? [] : [{ icon: "calendar", label: words.todayWord, open: opens("today") } as const]),
    ...(achievements ? [reached] : []),
    ...(shop && !desktop ? [{ icon: "shop", label: words.shop.title, open: opens("shop") } as const] : []),
    {
      icon: "settings",
      label: words.settingsWord,
      dot: remind ? words.alertSettings.reminder : undefined,
      open: opens("settings"),
    },
    ...(desktop ? [] : [{ icon: guide.icon, label: guide.title, open: { href: guide.href } }]),
    { icon: "exit", label: leave, open: { press: () => navigate("/") } },
  ];
  return (look, width, height) =>
    desktop
      ? menuList(tiles, () => openSurface(null), look)
      : menuPage(tiles, () => openSurface(null), look, { width, height, tablet: form === "tablet" });
};

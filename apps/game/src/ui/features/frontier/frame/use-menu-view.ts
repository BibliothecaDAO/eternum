import type { HudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { guideLink, useHowToPlay } from "@/ui/modules/leave-game-links";
import { formatAmount } from "@bibliothecadao/types";
import { useNavigate } from "react-router-dom";

import type { HudSurface } from "../hud/frontier-nav";
import { type HudNavForm, useHudPlaces } from "../hud/hud-places";
import { menuList, menuPage, type MenuTile } from "./menu-page";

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
  const placeNamed = (key: "feed" | "research" | "season"): MenuTile[] =>
    places
      .filter((place) => place.key === key)
      .map(({ icon, label, count, countLabel = label }) => ({
        icon,
        label,
        badge: count === undefined ? undefined : { count: formatAmount(count), label: countLabel },
        open: opens(key),
      }));
  const desktop = form === "desktop";
  const reached: MenuTile = {
    icon: "star",
    label: words.achievements.title,
    badge: newSteps > 0 ? { count: formatAmount(newSteps), label: words.achievements.newSteps(newSteps) } : undefined,
    open: opens("achievements"),
  };
  const leave = desktop ? words.settings.leaveGame : words.exit;
  const tiles: readonly MenuTile[] = [
    ...placeNamed("feed"),
    ...(desktop ? [] : [...placeNamed("research"), ...placeNamed("season")]),
    ...(desktop ? [] : [{ icon: "sun", label: words.todayWord, open: opens("today") } as const]),
    ...(achievements ? [reached] : []),
    ...(shop && !desktop ? [{ icon: "shop", label: words.shop.title, open: opens("shop") } as const] : []),
    {
      icon: "settings",
      label: words.settingsWord,
      badge: remind ? { count: formatAmount(1), label: words.alertSettings.reminder } : undefined,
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

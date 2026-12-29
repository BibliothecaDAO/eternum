import type { HudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { guideLink, useHowToPlay } from "@/ui/modules/leave-game-links";
import { formatAmount } from "@bibliothecadao/types";
import { useNavigate } from "react-router-dom";

import type { HudSurface } from "../hud/frontier-nav";
import { type HudNavForm, useHudPlaces } from "../hud/hud-places";
import type { PlaceView } from "./use-place-views";
import { menuPage, type MenuTile } from "./menu-page";

interface MenuInput {
  form: HudNavForm;
  buttons: readonly PlaceView[];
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
  buttons,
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
  const opens = (surface: HudSurface) => () => openSurface(surface);
  const places = useHudPlaces({ researchReady, feedUnread, chatUnread: 0 });
  const hasButton = (key: HudSurface) => buttons.some((button) => button.key === key);
  const shortcuts = places.flatMap(({ key, icon, label, count, countLabel = label }): MenuTile[] =>
    key === "chat" || hasButton(key)
      ? []
      : [
          {
            icon,
            label,
            badge: count === undefined ? undefined : { count: formatAmount(count), label: countLabel },
            press: opens(key),
          },
        ],
  );
  const reached: MenuTile = {
    icon: "star",
    label: words.achievements.title,
    badge: newSteps > 0 ? { count: formatAmount(newSteps), label: words.achievements.newSteps(newSteps) } : undefined,
    press: opens("achievements"),
  };
  const tiles: readonly MenuTile[] = [
    ...shortcuts,
    ...(achievements ? [reached] : []),
    ...(shop && !hasButton("shop") ? [{ icon: "shop", label: words.shop.title, press: opens("shop") } as const] : []),
    {
      icon: "settings",
      label: words.settingsWord,
      badge: remind ? { count: formatAmount(1), label: words.alertSettings.reminder } : undefined,
      press: opens("settings"),
    },
  ];
  return (look, width, height) =>
    menuPage({ tiles, guide, leave: () => navigate("/"), close: () => openSurface(null) }, look, {
      width,
      height,
      desktop: form === "desktop",
    });
};

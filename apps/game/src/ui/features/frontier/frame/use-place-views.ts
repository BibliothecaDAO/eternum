import { formatAmount } from "@bibliothecadao/types";
import { useNavigate } from "react-router-dom";

import type { HudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import { guideLink, useHowToPlay } from "@/ui/modules/leave-game-links";
import type { HudSurface } from "../hud/frontier-nav";
import { useHudPlaces } from "../hud/hud-places";
import { menuPage, type MenuTile } from "./menu-page";

export interface PlaceView {
  key: MenuTile["key"] | "chat" | "menu" | "guide" | "leave";
  label: string;
  spoken: string;
  count?: { value: string; label?: string };
  current: boolean;
  expanded?: boolean;
  press?: () => void;
  href?: string;
}

interface PlacesInput {
  desktop: boolean;
  surface: HudSurface | null;
  openSurface: (surface: HudSurface | null) => void;
  researchReady?: boolean;
  feedUnread: number;
  chatUnread: number;
  shop: boolean;
  achievements: boolean;
  newSteps: number;
  remind: boolean;
}

const useEntries = ({
  surface,
  openSurface,
  researchReady,
  feedUnread,
  chatUnread,
  shop,
  achievements,
  newSteps,
  remind,
}: PlacesInput) => {
  const places = useHudPlaces({ researchReady, feedUnread, chatUnread, chatOpen: surface === "chat" });
  const opens = (key: HudSurface) => () => openSurface(surface === key ? null : key);
  const tiles = places.flatMap(({ key, label, count, countLabel = label }): MenuTile[] =>
    key === "chat"
      ? []
      : [
          {
            key,
            label,
            badge: count === undefined ? undefined : { count: formatAmount(count), label: countLabel },
            press: opens(key),
          },
        ],
  );
  if (achievements)
    tiles.push({
      key: "achievements",
      label: words.achievements.title,
      badge: newSteps > 0 ? { count: formatAmount(newSteps), label: words.achievements.newSteps(newSteps) } : undefined,
      press: opens("achievements"),
    });
  if (shop) tiles.push({ key: "shop", label: words.shop.title, press: opens("shop") });
  tiles.push({
    key: "settings",
    label: words.settingsWord,
    badge: remind ? { count: formatAmount(1), label: words.alertSettings.reminder } : undefined,
    press: opens("settings"),
  });
  const chat = places.find(({ key }) => key === "chat")!;
  return { tiles, chat, opens };
};

export const usePlaceViews = (input: PlacesInput) => {
  const navigate = useNavigate();
  const guide = guideLink(useHowToPlay());
  const leave = () => navigate("/");
  const { tiles, chat, opens } = useEntries(input);
  const { surface, desktop, openSurface } = input;
  const places: PlaceView[] = [];
  if (desktop) {
    for (const { key, label, badge, press } of tiles) {
      const current = surface === key;
      places.push({
        key,
        label,
        spoken: label,
        press,
        current,
        expanded: current,
        count: badge && { value: badge.count, label: badge.label },
      });
    }
    places.push(
      { key: "guide", label: guide.title, spoken: guide.title, current: false, href: guide.href },
      { key: "leave", label: words.settings.leaveGame, spoken: words.settings.leaveGame, current: false, press: leave },
    );
  } else {
    const news = input.feedUnread + input.newSteps + (input.researchReady ? 1 : 0) + (input.remind ? 1 : 0);
    places.push(
      {
        key: chat.key,
        label: chat.label,
        spoken: chat.ariaLabel,
        current: false,
        expanded: surface === "chat",
        press: opens(chat.key),
        count: chat.count === undefined ? undefined : { value: String(chat.count), label: chat.countLabel },
      },
      {
        key: "menu",
        label: words.menu,
        spoken: words.menu,
        current: false,
        expanded: surface === "menu",
        press: opens("menu"),
        count: news > 0 ? { value: formatAmount(news), label: words.unreadUpdates(news) } : undefined,
      },
    );
  }
  const menu = (look: HudLook, width: number, height: number) =>
    menuPage({ tiles, guide, leave, close: () => openSurface(null) }, look, { width, height });
  return { places, menu };
};

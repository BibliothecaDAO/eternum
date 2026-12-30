import { formatAmount } from "@bibliothecadao/types";

import type { HudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import type { HudSurface } from "../hud/frontier-nav";
import { useHudPlaces } from "../hud/hud-places";
import { achievementBadge } from "../achievements/new-steps";
import { menuPage, type MenuTile } from "./menu-page";

export interface PlaceView {
  key: MenuTile["key"] | "chat" | "menu";
  label: string;
  spoken: string;
  count?: { value: string; label?: string };
  current: boolean;
  expanded?: boolean;
  press?: () => void;
}

interface PlacesInput {
  desktop: boolean;
  surface: HudSurface | null;
  openSurface: (surface: HudSurface | null) => void;
  researchReady?: boolean;
  feedUnread: number;
  chatUnread: number;
  shop: boolean;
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
  newSteps,
  remind,
}: PlacesInput) => {
  const places = useHudPlaces({ researchReady, feedUnread, chatUnread, chatOpen: surface === "chat" });
  const opens = (key: HudSurface) => () => openSurface(surface === key ? null : key);
  const tiles = places.flatMap(({ key, label, count, countLabel = label }): MenuTile[] =>
    key === "chat" || key === "feed"
      ? []
      : [
          {
            key,
            label,
            badge:
              key === "season"
                ? achievementBadge(newSteps)
                : count === undefined
                  ? undefined
                  : { count: formatAmount(count), label: countLabel },
            press: opens(key),
          },
        ],
  );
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
  const { tiles, chat, opens } = useEntries(input);
  const { surface, desktop, openSurface } = input;
  const expanded = surface === "chat" || surface === "feed";
  const updates = (chat.count ?? 0) + input.feedUnread;
  const chatView: PlaceView = {
    key: "chat",
    label: chat.label,
    spoken: chat.ariaLabel,
    current: false,
    expanded,
    press: () => openSurface(expanded ? null : "chat"),
    count: updates
      ? { value: formatAmount(updates), label: input.feedUnread ? words.unreadUpdates(updates) : chat.countLabel }
      : undefined,
  };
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
  } else {
    const news = input.newSteps + (input.researchReady ? 1 : 0) + (input.remind ? 1 : 0);
    places.push(chatView, {
      key: "menu",
      label: words.menu,
      spoken: words.menu,
      current: false,
      expanded: surface === "menu",
      press: opens("menu"),
      count: news > 0 ? { value: formatAmount(news), label: words.unreadUpdates(news) } : undefined,
    });
  }
  const menu = (look: HudLook, width: number, height: number) =>
    menuPage({ tiles, close: () => openSurface(null) }, look, { width, height });
  return { places, menu, chat: chatView };
};

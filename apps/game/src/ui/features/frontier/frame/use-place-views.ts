import { words } from "@/ui/design-system/kit/words";
import { formatAmount } from "@bibliothecadao/types";

import type { HudSurface } from "../hud/frontier-nav";
import { useHudPlaces } from "../hud/hud-places";

const DESKTOP_ORDER = ["research", "season", "shop", "menu"] as const satisfies readonly HudSurface[];
const HANDHELD_ORDER = ["chat", "menu"] as const satisfies readonly HudSurface[];
const IN_THE_MENU: readonly (HudSurface | null)[] = ["menu", "feed", "achievements", "settings"];

export interface PlaceView {
  key: (typeof DESKTOP_ORDER | typeof HANDHELD_ORDER)[number];
  label: string;
  spoken: string;
  count?: { value: string; label?: string };
  current: boolean;
  expanded?: boolean;
  press: () => void;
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

export const usePlaceViews = (input: PlacesInput): PlaceView[] => {
  const { desktop, surface, openSurface, researchReady, feedUnread, chatUnread, shop, newSteps, remind } = input;
  const places = useHudPlaces({ researchReady, feedUnread, chatUnread, chatOpen: surface === "chat" });
  const news = feedUnread + newSteps + (researchReady && !desktop ? 1 : 0) + (remind ? 1 : 0);
  const order = desktop ? DESKTOP_ORDER : HANDHELD_ORDER;
  return order.flatMap((key): PlaceView[] => {
    const expanded = desktop && key === "menu" ? IN_THE_MENU.includes(surface) : surface === key;
    const standing = {
      key,
      expanded,
      current: desktop && expanded,
      press: () => openSurface(expanded ? null : key),
    };
    if (key === "menu")
      return [
        {
          ...standing,
          label: words.menu,
          spoken: words.menu,
          count: news > 0 ? { value: formatAmount(news), label: words.unreadUpdates(news) } : undefined,
        },
      ];
    if (key === "shop") return shop ? [{ ...standing, label: words.shop.title, spoken: words.shop.title }] : [];
    const place = places.find((item) => item.key === key);
    if (!place) return [];
    const { label, ariaLabel, count, countLabel } = place;
    return [
      {
        ...standing,
        label,
        spoken: ariaLabel,
        count: count === undefined ? undefined : { value: String(count), label: countLabel },
      },
    ];
  });
};

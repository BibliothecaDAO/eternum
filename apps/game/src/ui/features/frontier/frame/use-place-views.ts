import { words } from "@/ui/design-system/kit/words";
import { formatAmount } from "@bibliothecadao/types";

import type { HudSurface } from "../hud/frontier-nav";
import { useHudPlaces } from "../hud/hud-places";
import type { PlaceView } from "./places";

const DESKTOP_ORDER = ["research", "season", "shop", "menu"] as const satisfies readonly HudSurface[];
const HANDHELD_ORDER = ["menu", "chat"] as const satisfies readonly HudSurface[];
const IN_THE_MENU: readonly (HudSurface | null)[] = ["menu", "feed", "achievements", "settings"];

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
  const standing = (key: HudSurface) => ({
    key,
    current: desktop && surface === key,
    press: () => openSurface(surface === key ? null : key),
  });
  const views = places.map(
    ({ key, label, ariaLabel, icon, count, countLabel }): PlaceView => ({
      ...standing(key),
      label,
      spoken: ariaLabel,
      icon,
      count: count === undefined ? undefined : { value: String(count), label: countLabel },
    }),
  );
  const standingPlaces = new Map<string, PlaceView>(views.map((view) => [view.key, view]));
  if (shop)
    standingPlaces.set("shop", {
      ...standing("shop"),
      label: words.shop.title,
      spoken: words.shop.title,
      icon: "shop",
    });
  const news = feedUnread + newSteps + (researchReady && !desktop ? 1 : 0);
  standingPlaces.set("menu", {
    ...standing("menu"),
    current: desktop && IN_THE_MENU.includes(surface),
    expanded: surface === "menu",
    label: words.menu,
    spoken: words.menu,
    icon: "settings",
    count: news > 0 ? { value: formatAmount(news), label: words.unreadUpdates(news) } : undefined,
    dot: news === 0 && remind ? words.alertSettings.reminder : undefined,
  });
  return (desktop ? DESKTOP_ORDER : HANDHELD_ORDER).flatMap((key) => standingPlaces.get(key) ?? []);
};

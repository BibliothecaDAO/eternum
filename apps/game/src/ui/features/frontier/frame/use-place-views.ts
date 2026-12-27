import { words } from "@/ui/design-system/kit/words";
import { formatAmount } from "@bibliothecadao/types";

import type { HudSurface } from "../hud/frontier-nav";
import { feedInBar, type HudNavForm, useHudPlaces } from "../hud/hud-places";
import type { PlaceView } from "./places";

const DESKTOP_ORDER = ["research", "season", "shop", "menu"] as const satisfies readonly HudSurface[];
const IN_THE_MENU: readonly (HudSurface | null)[] = ["menu", "feed", "achievements", "settings"];

interface PlacesInput {
  form: HudNavForm;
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
  const { form, surface, openSurface, researchReady, feedUnread, chatUnread, shop, newSteps, remind } = input;
  const places = useHudPlaces({ researchReady, feedUnread, chatUnread, chatOpen: surface === "chat" });
  const standing = (key: HudSurface) => ({
    key,
    current: surface === key,
    press: () => openSurface(surface === key ? null : key),
  });
  const views = places.map(
    ({ key, label, ariaLabel, icon, count, countLabel, countTone }): PlaceView => ({
      ...standing(key),
      label,
      spoken: ariaLabel,
      icon,
      count: count === undefined ? undefined : { value: String(count), label: countLabel, good: countTone === "good" },
    }),
  );
  if (form !== "desktop") return views.filter(({ key }) => key !== "feed" || feedInBar(form));
  const desktop = new Map<string, PlaceView>(views.map((view) => [view.key, view]));
  if (shop)
    desktop.set("shop", { ...standing("shop"), label: words.shop.title, spoken: words.shop.title, icon: "shop" });
  const news = feedUnread + newSteps;
  desktop.set("menu", {
    ...standing("menu"),
    current: IN_THE_MENU.includes(surface),
    expanded: surface === "menu",
    label: words.menu,
    spoken: words.menu,
    icon: "settings",
    count: news > 0 ? { value: formatAmount(news), label: words.unreadUpdates(news), good: false } : undefined,
    dot: news === 0 && remind ? words.alertSettings.reminder : undefined,
  });
  return DESKTOP_ORDER.flatMap((key) => desktop.get(key) ?? []);
};

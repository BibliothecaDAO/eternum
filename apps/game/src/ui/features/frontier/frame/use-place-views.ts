import { words } from "@/ui/design-system/kit/words";
import { formatShort } from "@bibliothecadao/types";

import type { HudSurface } from "../hud/frontier-nav";
import { feedInBar, type HudNavForm, useHudPlaces } from "../hud/hud-places";
import type { GloryView, PlaceView } from "./places";

const DESKTOP_ORDER = [
  "research",
  "feed",
  "season",
  "achievements",
  "shop",
  "settings",
] as const satisfies readonly HudSurface[];

interface PlacesInput {
  form: HudNavForm;
  surface: HudSurface | null;
  openSurface: (surface: HudSurface | null) => void;
  researchReady?: boolean;
  feedUnread: number;
  chatUnread: number;
  shop: boolean;
  achievements: boolean;
  remind: boolean;
}

export const usePlaceViews = (input: PlacesInput): PlaceView[] => {
  const { form, surface, openSurface, researchReady, feedUnread, chatUnread, shop, achievements, remind } = input;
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
  if (achievements)
    desktop.set("achievements", {
      ...standing("achievements"),
      label: words.achievements.title,
      spoken: words.achievements.title,
      icon: "star",
    });
  desktop.set("settings", {
    ...standing("settings"),
    label: words.settingsWord,
    spoken: words.settingsWord,
    icon: "settings",
    dot: remind ? words.alertSettings.reminder : undefined,
  });
  return DESKTOP_ORDER.flatMap((key) => desktop.get(key) ?? []);
};

export const gloryView = (glory: number | undefined): GloryView | null =>
  glory ? { value: formatShort(glory), tip: words.deep.glory(glory) } : null;

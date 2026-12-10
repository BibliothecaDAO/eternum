import "./phone-hud.css";

import type { ReactNode } from "react";

import { Icon, type IconMeaning } from "@/ui/design-system/icon";

import { useAlertsReminder } from "@/shell/profile/alerts-ask";
import { words } from "@/ui/design-system/kit/words";

import { feedInBar, feedPlaceDot, useHudNavForm, useHudPlaces, type HudNavForm } from "./hud-places";

export type HudSurface =
  | "realm"
  | "research"
  | "feed"
  | "chat"
  | "menu"
  | "today"
  | "settings"
  | "season"
  | "army"
  | "army-lost"
  | "shop";

type PlacesState = {
  surface: HudSurface | null;
  onSurface: (surface: HudSurface | null) => void;
  researchReady?: boolean;
  feedUnread: number;
  chatUnread: number;
  placeTabs?: ReactNode;
};

const BASE_MENU_SURFACES: readonly HudSurface[] = ["menu", "settings"];

const isMenuSurface = (surface: HudSurface | null, feedInMenu: boolean): boolean =>
  surface !== null && (BASE_MENU_SURFACES.includes(surface) || (feedInMenu && surface === "feed"));

export const phoneMenuProps = ({
  surface,
  onSurface,
  feedUnread,
  form,
  remind = false,
}: Pick<PlacesState, "surface" | "onSurface" | "feedUnread"> & { form: HudNavForm; remind?: boolean }) => {
  const feedInMenu = !feedInBar(form);
  return {
    open: isMenuSurface(surface, feedInMenu),
    dot: (feedInMenu ? feedPlaceDot(feedUnread) : undefined) ?? (remind ? words.alertSettings.reminder : undefined),
    onOpen: () => onSurface(surface === "menu" ? null : "menu"),
  };
};

export const usePhoneMenuProps = (state: Pick<PlacesState, "surface" | "onSurface" | "feedUnread">) =>
  phoneMenuProps({ ...state, form: useHudNavForm(), remind: useAlertsReminder() });

const usePlaces = ({ surface, researchReady, feedUnread, chatUnread }: PlacesState) =>
  useHudPlaces({
    researchReady,
    feedUnread,
    chatUnread,
    chatOpen: surface === "chat",
  });

export const PhoneTabBar = (state: PlacesState) => {
  const { surface, onSurface, placeTabs } = state;
  const places = usePlaces(state);
  const showFeed = feedInBar(useHudNavForm());
  const tabs = places.filter((place) => showFeed || place.key !== "feed");
  const toggle = (target: HudSurface) => onSurface(surface === target ? null : target);
  return (
    <nav aria-label="Places" className="ui-popover frontier-tab-bar pointer-events-auto">
      {placeTabs}
      {tabs.map((place) => (
        <PlaceTab
          key={place.key}
          {...placeTab(place)}
          current={surface === place.key}
          onPress={() => toggle(place.key)}
        />
      ))}
    </nav>
  );
};

type PlaceTabProps = {
  label: string;
  ariaLabel?: string;
  icon: IconMeaning;
  count?: number;
  countTone?: "good";
  countLabel?: string;
  current: boolean;
  onPress: () => void;
};

const PlaceTab = ({
  label,
  ariaLabel = label,
  icon,
  count,
  countTone,
  countLabel,
  current,
  onPress,
}: PlaceTabProps) => (
  <button
    type="button"
    aria-label={ariaLabel}
    aria-current={current ? "page" : undefined}
    className="frontier-tab"
    onClick={onPress}
  >
    <span className="frontier-tab__icon">
      <Icon name={icon} size={24} loading="eager" decoding="sync" />
      {count !== undefined && (
        <span className="frontier-tab__badge" data-tone={countTone} aria-label={countLabel}>
          {count}
        </span>
      )}
    </span>
    <span className="frontier-tab__label">{label}</span>
  </button>
);

const placeTab = (place: ReturnType<typeof usePlaces>[number]) => ({
  label: place.label,
  ariaLabel: place.ariaLabel,
  icon: place.icon,
  count: place.count,
  countTone: place.countTone,
  countLabel: place.countLabel,
});

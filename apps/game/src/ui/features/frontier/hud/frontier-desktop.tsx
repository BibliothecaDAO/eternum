import "./frontier-bar.css";
import "./frontier-desktop.css";

import { HUD_COLUMN_MARK } from "@/three/utils/labels/hud-clearance";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { SheetDock } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { useAlertsReminder } from "@/shell/profile/alerts-ask";
import { useUnreadImportantCount } from "@/ui/features/event-feed/quick-feed";
import { FollowingArmyPill } from "@/ui/features/world/containers/top-header/following-army-pill";
import { HudFoot } from "@/ui/features/world/hud/desktop-hud";
import { HudMinimap } from "@/ui/features/world/hud/minimap";
import { formatShort } from "@bibliothecadao/types";
import { type ReactNode, useState } from "react";

import type { HudSurface } from "./frontier-nav";
import { hudGloryTip, showHudGlory, type HudGloryState } from "./hud-glory";
import { useHudPlaces } from "./hud-places";
import { HudPopoverRoot } from "./hud-popover";
import { useHudScale } from "./hud-scale";

export const FrontierDesktop = ({
  placeSwitch,
  clock,
  quest,
  realm,
  armies,
  page,
  widePage = false,
  foot,
  places,
  chat,
  children,
}: {
  placeSwitch: ReactNode;
  clock: ReactNode;
  quest?: ReactNode;
  realm?: ReactNode;
  armies?: ReactNode;
  page?: ReactNode;
  widePage?: boolean;
  foot?: ReactNode;
  places: ReactNode;
  chat?: ReactNode;
  children?: ReactNode;
}) => {
  const [railPanel, setRailPanel] = useState<HTMLElement | null>(null);
  const [popoverNode, setPopoverNode] = useState<HTMLElement | null>(null);
  const scale = useHudScale();
  return (
    <HudPopoverRoot.Provider value={{ node: popoverNode, scale }}>
      <div style={{ zoom: scale }}>
        <div className="frontier-top-bar pointer-events-none">
          <header aria-label="Game controls" className="frontier-crown pointer-events-none">
            {placeSwitch}
            {clock}
            {quest}
          </header>
          {places}
        </div>
        <aside
          {...HUD_COLUMN_MARK}
          aria-label={words.realm}
          className="frontier-corner frontier-corner--left pointer-events-none"
        >
          {realm}
          {armies}
          <HudMinimap className="frontier-minimap" />
        </aside>
        <FrontierRail onPanel={setRailPanel} page={page} wide={widePage && Boolean(page)} />
        <HudFoot>
          <div className="pointer-events-none flex flex-col items-center gap-3">{foot}</div>
        </HudFoot>
        <FollowingArmyPill />
        {chat && <div className="frontier-chat-dock pointer-events-none">{chat}</div>}
        <SheetDock.Provider value={railPanel}>{children}</SheetDock.Provider>
        <div ref={setPopoverNode} className="frontier-popover-room" />
      </div>
    </HudPopoverRoot.Provider>
  );
};

const FrontierRail = ({
  onPanel,
  page,
  wide,
}: {
  onPanel: (panel: HTMLElement | null) => void;
  page?: ReactNode;
  wide: boolean;
}) => (
  <aside
    {...HUD_COLUMN_MARK}
    aria-label="Guided rail"
    data-hud-rail
    data-frontier-rail
    data-wide={wide || undefined}
    className="frontier-corner frontier-corner--right pointer-events-none"
  >
    <div ref={onPanel} data-rail-panel className="flex min-h-0 flex-1 flex-col gap-2 empty:hidden" />
    {page && (
      <div
        data-right-page
        data-wide-page={wide ? "" : undefined}
        className={
          wide
            ? "pointer-events-none flex min-h-0 flex-col [&>[data-kit-frame]]:pointer-events-auto [&>[data-kit-frame]]:max-h-full [&>[data-kit-frame]]:w-full"
            : "pointer-events-none flex min-h-0 flex-col gap-2 [&>[data-kit-frame]]:pointer-events-auto [&>[data-kit-frame]]:max-h-full"
        }
      >
        {page}
      </div>
    )}
  </aside>
);

const DESKTOP_PLACE_ORDER = ["research", "feed", "season", "shop", "settings"] as const satisfies readonly HudSurface[];

const SETTINGS_PLACE = {
  key: "settings",
  label: words.settingsWord,
  ariaLabel: words.settingsWord,
  icon: "settings",
} as const;

const SHOP_PLACE = {
  key: "shop",
  label: words.shop.title,
  ariaLabel: words.shop.title,
  icon: "shop",
} as const;

export const FrontierPlaces = ({
  surface,
  onSurface,
  research,
  shop = false,
  glory,
  lead,
}: {
  surface: HudSurface | null;
  onSurface: (surface: HudSurface | null) => void;
  research?: boolean;
  shop?: boolean;
  glory?: HudGloryState | null;
  lead?: ReactNode;
}) => {
  const unread = useUnreadImportantCount(surface === "feed");
  const places = new Map<HudSurface, PlaceTab>(
    useHudPlaces({ researchReady: research, feedUnread: unread, chatUnread: 0 }).map((place) => [place.key, place]),
  );
  const remind = useAlertsReminder();
  places.set("settings", remind ? { ...SETTINGS_PLACE, dot: words.alertSettings.reminder } : SETTINGS_PLACE);
  if (shop) places.set("shop", SHOP_PLACE);
  const tabs = DESKTOP_PLACE_ORDER.flatMap((key) => places.get(key) ?? []);
  const toggle = (key: HudSurface) => onSurface(surface === key ? null : key);
  const seasonGlory = showHudGlory(glory) ? glory : null;
  return (
    <div className="frontier-commands pointer-events-auto">
      {lead}
      <nav aria-label="Places" role="tablist" className="frontier-places">
        {tabs.map((tab) => {
          const withGlory = tab.key === "season" && seasonGlory !== null;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={surface === tab.key}
              aria-label={tab.ariaLabel}
              data-glory={withGlory ? "true" : undefined}
              data-tip={withGlory ? hudGloryTip(seasonGlory) : undefined}
              className="ui-popover ui-pick frontier-place"
              onClick={() => toggle(tab.key)}
            >
              <Icon name={tab.icon} size={16} />
              <span>{tab.label}</span>
              {withGlory && <SeasonGloryReadout glory={seasonGlory} />}
              {tab.dot && <span className="frontier-place__dot" data-dot="" aria-label={tab.dot} />}
              {tab.count !== undefined && (
                <span
                  className="frontier-place__badge"
                  data-tone={tab.countTone}
                  data-shape={tab.countTone === "good" ? "diamond" : undefined}
                  aria-label={tab.countLabel}
                >
                  <span className="frontier-place__badge-value">{tab.count}</span>
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};

const SeasonGloryReadout = ({ glory }: { glory: HudGloryState }) => (
  <>
    <span className="frontier-place__sep" aria-hidden="true">
      ·
    </span>
    <span className="frontier-place__glory" data-glory-value="">
      {formatShort(glory.glory)}
    </span>
    {glory.active && <span className="frontier-place__live" data-glory-live="" aria-hidden="true" />}
  </>
);

type PlaceTab = {
  key: HudSurface;
  label: string;
  ariaLabel: string;
  icon: IconMeaning;
  count?: number;
  countLabel?: string;
  countTone?: "good";
  dot?: string;
};

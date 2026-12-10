import "./phone-hud.css";

import { Icon as SemanticIcon, type IconMeaning } from "@/ui/design-system/icon";
import { HudPage } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { useAlertsReminder } from "@/shell/profile/alerts-ask";
import { GuideTile } from "@/ui/modules/leave-game-links";
import { formatAmount } from "@bibliothecadao/types";

import { feedInBar, HUD_PLACES, useHudNavForm } from "./hud-places";

const FEED = HUD_PLACES.find((place) => place.key === "feed")!;

export const MenuPage = ({
  onFeed,
  onShop,
  onToday,
  onSettings,
  events = 0,
  guide,
  onExit,
  onClose,
}: {
  onFeed: () => void;
  onShop?: () => void;
  onToday: () => void;
  onSettings: () => void;
  events?: number;
  guide: string;
  onExit: () => void;
  onClose: () => void;
}) => {
  const showFeed = !feedInBar(useHudNavForm());
  const remind = useAlertsReminder();
  return (
    <HudPage label={words.menu} icon="menu" onClose={onClose}>
      <nav className="menu-tiles">
        {showFeed && (
          <MenuTile
            icon={FEED.icon}
            label={FEED.label}
            badge={events > 0 ? { count: formatAmount(events), label: words.unreadFeedEvents(events) } : undefined}
            onClick={onFeed}
          />
        )}
        <MenuTile icon="calendar" label={words.todayWord} onClick={onToday} />
        {onShop && <MenuTile icon="shop" label={words.shop.title} onClick={onShop} />}
        <MenuTile
          icon="settings"
          label={words.settingsWord}
          dot={remind ? words.alertSettings.reminder : undefined}
          onClick={onSettings}
        />
        <GuideTile guide={guide} className="menu-tile" />
        <MenuTile icon="exit" label={words.exit} onClick={onExit} />
      </nav>
    </HudPage>
  );
};

const MenuTile = ({
  icon,
  label,
  badge,
  dot,
  onClick,
}: {
  icon: IconMeaning;
  label: string;
  badge?: { count: string; label: string };
  dot?: string;
  onClick: () => void;
}) => (
  <button type="button" className="menu-tile" aria-label={label} onClick={onClick}>
    <SemanticIcon name={icon} size={40} />
    <span className="menu-tile__label">{label}</span>
    {badge && (
      <span className="menu-tile__badge" aria-label={badge.label}>
        {badge.count}
      </span>
    )}
    {dot && <span className="menu-tile__dot" data-dot="" aria-label={dot} />}
  </button>
);

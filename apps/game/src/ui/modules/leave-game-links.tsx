import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { HOW_TO_PLAY_BY_MODE } from "@/shell/community";
import { WHATS_NEW_PATH } from "@/shell/news/news-route";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { HudRow } from "@/ui/design-system/kit/hud-elements";
import { PROFILE_WORDS, WORDS } from "@/ui/design-system/kit/words";

interface LeaveGameLink {
  icon: IconMeaning;
  title: string;
  href: string;
}

export const useHowToPlay = (): string => HOW_TO_PLAY_BY_MODE[useGameModeConfig().id];

const guideLink = (guide: string): LeaveGameLink => ({ icon: "guide", title: PROFILE_WORDS.guide, href: guide });

const leaveGameLinks = (guide: string): readonly LeaveGameLink[] => [
  guideLink(guide),
  { icon: "book", title: WORDS.whatsNew, href: WHATS_NEW_PATH },
];

const hostOf = (href: string) => new URL(href, window.location.origin).host;

export const LeaveGameRows = ({ guide }: { guide: string }) => (
  <>
    {leaveGameLinks(guide).map((link) => (
      <HudRow
        key={link.href}
        lead={<Icon name={link.icon} size={22} />}
        title={link.title}
        detail={hostOf(link.href)}
        href={link.href}
      />
    ))}
  </>
);

export const GuideTile = ({ guide, className }: { guide: string; className: string }) => {
  const link = guideLink(guide);
  return (
    <a className={className} href={link.href} target="_blank" rel="noopener noreferrer">
      <Icon name={link.icon} size={40} />
      <span className={`${className}__label`}>{link.title}</span>
    </a>
  );
};

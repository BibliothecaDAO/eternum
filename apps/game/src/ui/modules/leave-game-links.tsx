import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { HOW_TO_PLAY_BY_MODE } from "@/shell/community";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";

interface LeaveGameLink {
  icon: IconMeaning;
  title: string;
  href: string;
}

export const useHowToPlay = (): string => HOW_TO_PLAY_BY_MODE[useGameModeConfig().id];

export const guideLink = (guide: string): LeaveGameLink => ({ icon: "guide", title: words.profile.guide, href: guide });

export const GuideTile = ({ guide, className }: { guide: string; className: string }) => {
  const link = guideLink(guide);
  return (
    <a className={className} href={link.href} target="_blank" rel="noopener noreferrer">
      <Icon name={link.icon} size={40} />
      <span className={`${className}__label`}>{link.title}</span>
    </a>
  );
};

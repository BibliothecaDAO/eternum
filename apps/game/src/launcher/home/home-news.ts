import { sharedWords } from "@bibliothecadao/types";

import { lordsTextOf } from "@/shell/value/ledger";
import type { SeasonRewardState } from "@/shell/value/season-reward-context";
import { placePicture } from "@/three/constants/kit-pictures";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { AttackedSite } from "./guard-attack";
import type { TodayQuest } from "./today-quest";

export interface HomeNews {
  iconUrl: string;
  title: string;
  line: string | null;
  danger?: true;
  action?: { word: string; press: () => void; busy?: boolean };
}

export interface HomeHappenings {
  attack: (Pick<AttackedSite, "kind" | "siteName"> & { go: () => void }) | null;
  prize: { seasonTitle: string; line: string; open: () => void } | null;
  quest: Pick<TodayQuest, "day" | "objective" | "progress" | "target" | "standing" | "claim"> | null;
}

const questNews = ({
  day,
  objective,
  progress,
  target,
  standing,
  claim,
}: NonNullable<HomeHappenings["quest"]>): HomeNews => {
  if (standing === "running")
    return {
      iconUrl: placePicture("quest"),
      title: words.launcherHome.onDay(words.opening.titles.quest(), day),
      line: words.launcherHome.questDone(objective, progress, target),
    };
  return {
    iconUrl: placePicture("quest"),
    ...(standing === "failed"
      ? { title: words.launcherHome.claimFailed, line: null }
      : { title: words.opening.titles["daily-quest"](), line: words.launcherHome.questReward }),
    action: {
      word: words.dayBanner.claim,
      press: claim,
      busy: standing === "claiming",
    },
  };
};

export const homeNewsOf = ({ attack, prize, quest }: HomeHappenings): HomeNews | null => {
  if (attack)
    return {
      iconUrl: iconUrl("warning"),
      title: sharedWords.alerts.settings[attack.kind],
      line: attack.siteName,
      danger: true,
      action: { word: words.launcherHome.go, press: attack.go },
    };
  if (prize)
    return {
      iconUrl: placePicture("season"),
      title: words.seasonReward.ended(prize.seasonTitle),
      line: prize.line,
      action: { word: words.cosmetics.open, press: prize.open },
    };
  return quest && questNews(quest);
};

export const prizeLineOf = (reward: SeasonRewardState): string => {
  if (reward.status === "paid") return words.launcherHome.prize(lordsTextOf(reward.lords));
  return reward.status === "waiting" ? words.launcherHome.prizeReady : words.launcherHome.prizeOnTheWay;
};

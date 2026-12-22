import { sharedWords } from "@bibliothecadao/types";

import { lordsTextOf } from "@/shell/value/ledger";
import type { SeasonRewardState } from "@/shell/value/season-reward-context";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { AttackedSite } from "./guard-attack";
import type { TodayQuest } from "./today-quest";

export interface HomeNews {
  icon: IconMeaning;
  title: string;
  line: string | null;
  danger?: true;
  action?: { word: string; press: () => void; busy?: string };
}

export interface HomeHappenings {
  attack: (Pick<AttackedSite, "kind" | "siteName"> & { go: () => void }) | null;
  prize: { seasonTitle: string; line: string; open: () => void } | null;
  quest: Pick<TodayQuest, "objective" | "progress" | "target" | "standing" | "claim"> | null;
}

const questNews = ({
  objective,
  progress,
  target,
  standing,
  claim,
}: NonNullable<HomeHappenings["quest"]>): HomeNews => {
  if (standing === "running")
    return {
      icon: "hourglass",
      title: words.opening.titles.quest(),
      line: words.launcherHome.questDone(objective, progress, target),
    };
  return {
    icon: "hourglass",
    ...(standing === "failed"
      ? { title: words.launcherHome.claimFailed, line: null }
      : { title: words.opening.titles["daily-quest"](), line: words.launcherHome.questReward }),
    action: {
      word: words.dayBanner.claim,
      press: claim,
      busy: standing === "claiming" ? words.dayBanner.claiming : undefined,
    },
  };
};

export const homeNewsOf = ({ attack, prize, quest }: HomeHappenings): HomeNews | null => {
  if (attack)
    return {
      icon: "warning",
      title: sharedWords.alerts.settings[attack.kind],
      line: attack.siteName,
      danger: true,
      action: { word: words.launcherHome.go, press: attack.go },
    };
  if (prize)
    return {
      icon: "crown",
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

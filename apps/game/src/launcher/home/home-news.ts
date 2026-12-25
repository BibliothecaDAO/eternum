import { sharedWords } from "@bibliothecadao/types";

import { lordsTextOf } from "@/shell/value/ledger";
import type { SeasonRewardState } from "@/shell/value/season-reward-context";
import { placePicture } from "@/three/constants/kit-pictures";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { AttackedSite } from "./guard-attack";

export interface HomeNews {
  iconUrl: string;
  title: string;
  line: string | null;
  danger?: true;
  action?: { word: string; press: () => void };
}

export interface HomeHappenings {
  attack: (Pick<AttackedSite, "kind" | "siteName"> & { go: () => void }) | null;
  prize: { seasonTitle: string; line: string; open: () => void } | null;
}

export const homeNewsOf = ({ attack, prize }: HomeHappenings): HomeNews | null => {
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
  return null;
};

export const prizeLineOf = (reward: SeasonRewardState): string => {
  if (reward.status === "paid") return words.launcherHome.prize(lordsTextOf(reward.lords));
  return reward.status === "waiting" ? words.launcherHome.prizeReady : words.launcherHome.prizeOnTheWay;
};

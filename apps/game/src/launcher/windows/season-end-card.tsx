import { aspectName, formatAmount, formatDate, formatDuration, sharedWords } from "@bibliothecadao/types";
import { useNavigate } from "react-router-dom";

import { gameRefOf } from "@/shell/herald";
import { WALLET_PATH } from "@/shell/profile/settings-route";
import { aspectRaceStandings, seasonTitle } from "@/shell/season";
import { gloryOf } from "@/shell/season-tab/race-home";
import { resultsHref } from "@/shell/season-tab/results-link";
import { lordsTextOf } from "@/shell/value/ledger";
import { awaitsWallet, rewardWindowProgress, type SeasonEnd } from "@/shell/value/season-reward";
import type { SeasonRewardState } from "@/shell/value/season-reward-context";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { type Message, MessageCard } from "./message-card";

export const SeasonEndCard = ({ end, dismiss }: { end: SeasonEnd; dismiss: () => void }) => {
  const navigate = useNavigate();
  const leaveFor = (path: string) => () => {
    dismiss();
    navigate(path);
  };
  const { winner } = aspectRaceStandings(end.game.aspect_race, end.game.aspect_members ?? null);
  return (
    <MessageCard
      name="season-end"
      title={words.seasonReward.ended(seasonTitle(end.game))}
      painting="season-citadel"
      focus={[0.5, 0.04]}
      medal={aspectMeaning(winner?.id ?? end.aspect)}
      lines={[
        { text: winner ? words.aspectPage.won(winner.name) : words.aspectPage.noFinisher, strong: true },
        { text: placeOf(end) },
      ]}
      amount={end.reward ? amountOf(end.reward) : undefined}
      timeLeft={end.reward ? timeLeftOf(end.reward) : undefined}
      action={nextStep(end, leaveFor)}
      close={dismiss}
    />
  );
};

const placeOf = ({ member, members, aspect }: SeasonEnd): string =>
  member && gloryOf(member) > 0
    ? words.seasonReward.yourPlace(
        `#${member.rank}`,
        words.recap.ofAspectRealms(formatAmount(members), aspectName(aspect)),
      )
    : words.seasonReward.youPlayedFor(aspectName(aspect));

const nextStep = ({ game, reward }: SeasonEnd, leaveFor: (path: string) => () => void): Message["action"] => {
  if (!reward || !awaitsWallet(reward))
    return { label: words.seasonReward.seeSeason, press: leaveFor(resultsHref(gameRefOf(game))) };
  const isUrgent = reward.status === "waiting" && reward.urgent;
  return { label: isUrgent ? words.seasonReward.linkWalletNow : words.linkWallet, press: leaveFor(WALLET_PATH) };
};

const amountOf = (reward: SeasonRewardState): Message["amount"] => ({
  iconUrl: iconUrl("lords", 128),
  value:
    reward.status === "paid" ? `${lordsTextOf(reward.lords)} ${sharedWords.lords}` : words.seasonReward.waitingBadge,
  note: amountNote(reward),
});

const amountNote = (reward: SeasonRewardState): string => {
  if (reward.status === "waiting" && reward.urgent) return words.seasonReward.closesAt(formatDate(reward.deadline));
  if (awaitsWallet(reward)) return words.seasonReward.automaticLine;
  return reward.status === "paid" ? words.seasonReward.paidChip : words.seasonReward.sendingTitle;
};

const timeLeftOf = (reward: SeasonRewardState): Message["timeLeft"] =>
  reward.status === "waiting"
    ? {
        share: rewardWindowProgress(reward.secondsLeft) / 100,
        line: words.seasonReward.timeLeftToLink(formatDuration(reward.secondsLeft)),
        urgent: reward.urgent ? words.seasonReward.urgentSub : undefined,
      }
    : undefined;

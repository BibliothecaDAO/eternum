import { aspectName, formatAmount, formatDate, formatDuration, sharedWords } from "@bibliothecadao/types";
import { useNavigate } from "react-router-dom";

import { gameRefOf } from "@/shell/herald";
import { WALLET_PATH } from "@/shell/profile/settings-route";
import { aspectRaceStandings, seasonTitle } from "@/shell/season";
import { racePlaceOf } from "@/shell/season-tab/glory-rows";
import { resultsHref } from "@/shell/season-tab/results-link";
import { lordsTextOf } from "@/shell/value/ledger";
import { awaitsWallet, rewardWindowProgress, type SeasonEnd } from "@/shell/value/season-reward";
import type { SeasonRewardState } from "@/shell/value/season-reward-context";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { text, type UiNode, type UiText } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { type Message, MessageCard } from "./message-card";

const LORDS = 40;
const TIME_BAR = 8;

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
      lines={[
        { text: winner ? words.aspectPage.won(winner.name) : words.aspectPage.noFinisher, strong: true },
        { text: placeOf(end) },
      ]}
      rows={end.reward ? rewardRows(end.reward) : []}
      action={nextStep(end, leaveFor)}
      close={dismiss}
    />
  );
};

const placeOf = ({ member, members, aspect }: SeasonEnd): string => {
  const place = member ? racePlaceOf({ rank: member.rank, member }) : null;
  return place === null
    ? words.seasonReward.youPlayedFor(aspectName(aspect))
    : words.seasonReward.yourPlace(`#${place}`, words.recap.ofAspectRealms(formatAmount(members), aspectName(aspect)));
};

const nextStep = ({ game, reward }: SeasonEnd, leaveFor: (path: string) => () => void): Message["action"] => {
  if (!reward || !awaitsWallet(reward))
    return { label: words.seasonReward.seeSeason, press: leaveFor(resultsHref(gameRefOf(game))) };
  const isUrgent = reward.status === "waiting" && reward.urgent;
  return { label: isUrgent ? words.seasonReward.linkWalletNow : words.linkWallet, press: leaveFor(WALLET_PATH) };
};

const rewardRows = (reward: SeasonRewardState): UiNode[] => [
  windowKit().listRow({
    key: "lords",
    lead: [icon(courtIcon("lords"), LORDS)],
    title: text(lordsSaid(reward), windowKit().look.type.heading, windowKit().look.tone.gold),
    detail: lordsNote(reward),
    attributes: { "data-lords": reward.status },
  }),
  ...(reward.status === "waiting" ? timeLeftRows(reward) : []),
  ...(awaitsWallet(reward)
    ? [centred(walletNote(reward), windowKit().look.type.label, windowKit().look.tone.muted)]
    : []),
];

const lordsSaid = (reward: SeasonRewardState): string => {
  if (reward.status === "paid") return `${lordsTextOf(reward.lords)} ${sharedWords.lords}`;
  return reward.status === "waiting"
    ? words.seasonReward.waiting(lordsTextOf(reward.lords))
    : words.seasonReward.waitingBadge;
};

const lordsNote = (reward: SeasonRewardState): string | undefined => {
  if (reward.status === "waiting") return words.seasonReward.closesAt(formatDate(reward.deadline));
  if (awaitsWallet(reward)) return undefined;
  return reward.status === "paid" ? words.seasonReward.paidChip : words.seasonReward.sendingTitle;
};

const walletNote = (reward: SeasonRewardState): string =>
  reward.status === "waiting" && reward.urgent ? words.seasonReward.urgentSub : words.seasonReward.automaticLine;

const timeLeftRows = ({ secondsLeft, urgent }: Extract<SeasonRewardState, { status: "waiting" }>): UiNode[] => [
  windowKit().bar({
    value: rewardWindowProgress(secondsLeft),
    max: 100,
    tint: urgent ? "bad" : "gold",
    height: TIME_BAR,
  }),
  centred(
    words.seasonReward.timeLeftToLink(formatDuration(secondsLeft)),
    windowKit().look.type.strong,
    urgent ? windowKit().look.tone.bad : windowKit().look.tone.ink,
  ),
];

const centred = (line: string, letters: UiText["style"], color: UiText["color"]): UiNode =>
  text(line, letters, color, { align: "center", element: { tag: "p" } });

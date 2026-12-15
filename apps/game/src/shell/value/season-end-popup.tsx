import "./season-reward.css";

import { aspectName, formatAmount, formatDate, formatDuration, sharedWords } from "@bibliothecadao/types";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import { AppButton } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { ShellWindow } from "../frame/shell-window";
import { gameRefOf } from "../herald";
import { WALLET_PATH } from "../profile/settings-route";
import { aspectRaceStandings, seasonTitle } from "../season";
import { AspectBurst } from "../season-tab/aspect-burst";
import { gloryOf } from "../season-tab/race-home";
import { resultsHref } from "../season-tab/results-link";
import { lordsTextOf } from "./ledger";
import { awaitsWallet, rewardWindowProgress, type SeasonEnd, useSeasonEnd, useSeasonEndPopup } from "./season-reward";
import { SeasonRewardContext, type SeasonRewardState } from "./season-reward-context";

export const SeasonRewardProvider = ({ children }: { children: ReactNode }) => {
  const identity = useIdentitySession();
  if (identity.status !== "signed-in") return <>{children}</>;
  return <SignedInSeasonRewardProvider>{children}</SignedInSeasonRewardProvider>;
};

const SignedInSeasonRewardProvider = ({ children }: { children: ReactNode }) => {
  const end = useSeasonEnd();
  return (
    <SeasonRewardContext.Provider value={end?.reward ?? null}>
      {end && <SeasonEndPopup end={end} />}
      {children}
    </SeasonRewardContext.Provider>
  );
};

const SeasonEndPopup = ({ end }: { end: SeasonEnd }) => {
  const navigate = useNavigate();
  const { open, dismiss } = useSeasonEndPopup(end);
  if (!open) return null;
  const leaveFor = (path: string) => () => {
    dismiss();
    navigate(path);
  };
  const needsWallet = end.reward !== null && awaitsWallet(end.reward);
  return (
    <ShellWindow title={words.seasonReward.ended(seasonTitle(end.game))} onClose={dismiss}>
      <div className="reward-popup" data-reward-popup>
        <SeasonWinner end={end} />
        {end.reward && <Prize reward={end.reward} />}
        {end.reward?.status === "waiting" && <LinkDeadline reward={end.reward} />}
        <div className="reward-popup__actions">
          {needsWallet && (
            <AppButton kind="primary" size="lg" icon="backpack" className="w-full" onClick={leaveFor(WALLET_PATH)}>
              {end.reward?.status === "waiting" && end.reward.urgent
                ? words.seasonReward.linkWalletNow
                : words.linkWallet}
            </AppButton>
          )}
          <AppButton
            kind={needsWallet ? "secondary" : "primary"}
            size="lg"
            icon="leaderboard"
            className="w-full"
            onClick={leaveFor(resultsHref(gameRefOf(end.game)))}
          >
            {words.seasonReward.seeSeason}
          </AppButton>
        </div>
      </div>
    </ShellWindow>
  );
};

const SeasonWinner = ({ end: { game, aspect, member, members } }: { end: SeasonEnd }) => {
  const { winner } = aspectRaceStandings(game.aspect_race, game.aspect_members ?? null);
  return (
    <div className="reward-popup__winner">
      {winner ? (
        <AspectBurst aspect={winner.id} size={88} player={aspect} />
      ) : (
        <AspectMark aspect={aspect} size={88} decorative />
      )}
      <h3 className="reward-popup__title">
        {winner ? words.aspectPage.won(winner.name) : words.aspectPage.noFinisher}
      </h3>
      <span className="reward-popup__place">
        {member && gloryOf(member) > 0
          ? words.seasonReward.yourPlace(
              `#${member.rank}`,
              words.recap.ofAspectRealms(formatAmount(members), aspectName(aspect)),
            )
          : words.seasonReward.youPlayedFor(aspectName(aspect))}
      </span>
    </div>
  );
};

const prizeLine = (reward: SeasonRewardState): string => {
  if (awaitsWallet(reward)) return words.seasonReward.automaticLine;
  if (reward.status === "paid") return words.seasonReward.paidChip;
  return words.seasonReward.sendingTitle;
};

const Prize = ({ reward }: { reward: SeasonRewardState }) => (
  <div className="reward-popup__hero">
    <span className="reward-popup__medallion">
      <Icon name="lords" size={32} />
    </span>
    <span className="reward-popup__amount">
      {reward.status === "paid" ? (
        <span className="reward-popup__number" data-reward-amount>
          {lordsTextOf(reward.lords)}
          <span className="reward-popup__unit">{sharedWords.lords}</span>
        </span>
      ) : (
        <span className="reward-popup__number">{words.seasonReward.waitingBadge}</span>
      )}
      <span className="reward-popup__sub">{prizeLine(reward)}</span>
    </span>
  </div>
);

const LinkDeadline = ({ reward }: { reward: Extract<SeasonRewardState, { status: "waiting" }> }) => {
  const left = formatDuration(reward.secondsLeft);
  const deadline = formatDate(reward.deadline);
  return (
    <div className="reward-popup__countdown" data-urgent={reward.urgent}>
      <div className="reward-popup__countdown-row">
        <span className="reward-popup__countdown-left">
          <Icon name="clock" size={16} />
          <span>{reward.urgent ? words.seasonReward.urgentTitle(left) : words.seasonReward.timeLeftToLink(left)}</span>
        </span>
        <span>{words.seasonReward.closesAt(deadline)}</span>
      </div>
      <div className="reward-popup__bar">
        <div className="reward-popup__bar-fill" style={{ width: `${rewardWindowProgress(reward.secondsLeft)}%` }} />
      </div>
      <span className="reward-popup__deadline-line">
        {reward.urgent ? words.seasonReward.urgentSub : words.linkWalletBy(deadline)}
      </span>
    </div>
  );
};

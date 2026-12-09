import "./season-reward.css";

import { sharedWords, formatDate, formatDuration } from "@bibliothecadao/types";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { Icon } from "@/ui/design-system/icon";
import { AppButton } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { ShellWindow } from "../frame/shell-window";
import { lordsTextOf } from "./ledger";
import { WALLET_PATH } from "../profile/settings-route";
import { rewardWindowProgress, useRewardPopupState, useSeasonReward } from "./season-reward";
import { SeasonRewardContext, useCurrentSeasonReward } from "./season-reward-context";

export const SeasonRewardProvider = ({ children }: { children: ReactNode }) => {
  const identity = useIdentitySession();
  if (identity.status !== "signed-in") return <>{children}</>;
  return <SignedInSeasonRewardProvider>{children}</SignedInSeasonRewardProvider>;
};

const SignedInSeasonRewardProvider = ({ children }: { children: ReactNode }) => {
  const reward = useSeasonReward();
  return (
    <SeasonRewardContext.Provider value={reward}>
      {children}
      <SeasonRewardPopup />
    </SeasonRewardContext.Provider>
  );
};

const SeasonRewardPopup = () => {
  const reward = useCurrentSeasonReward();
  const popup = useRewardPopupState(reward);
  const navigate = useNavigate();

  if (!popup.open || !reward || reward.status !== "waiting") return null;

  const formattedLords = lordsTextOf(reward.lords);
  const left = formatDuration(reward.secondsLeft);
  const deadline = formatDate(reward.deadline);
  const linkToWallet = () => {
    popup.dismiss();
    navigate(WALLET_PATH);
  };

  return (
    <ShellWindow title={words.seasonReward.windowLabel} onClose={popup.dismiss}>
      <div className="reward-popup" data-reward-popup data-urgent={reward.urgent || undefined}>
        <span className="reward-popup__eyebrow">
          {words.seasonReward.endedEyebrow(reward.seasonTitle, reward.aspectLabel)}
        </span>
        <h3 className="reward-popup__title">{words.seasonReward.title(formattedLords)}</h3>

        <div className="reward-popup__hero">
          <span className="reward-popup__medallion">
            <Icon name="lords" size={32} />
          </span>
          <span className="reward-popup__amount">
            <span className="reward-popup__number">
              {formattedLords}
              <span className="reward-popup__unit">{sharedWords.lords}</span>
            </span>
            <span className="reward-popup__sub">{words.seasonReward.gloryReward}</span>
          </span>
        </div>

        <div className="reward-popup__copy">
          <strong>{words.seasonReward.automaticLine}</strong>
          <span className="reward-popup__copy-sub">{words.seasonReward.noFeeLine}</span>
        </div>

        <div className="reward-popup__countdown" data-urgent={reward.urgent}>
          <div className="reward-popup__countdown-row">
            <span className="reward-popup__countdown-left">
              <Icon name="clock" size={16} />
              <span>
                {reward.urgent
                  ? words.seasonReward.urgentTitle(left, formattedLords)
                  : words.seasonReward.timeLeftToLink(left)}
              </span>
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

        <div className="reward-popup__actions">
          <AppButton kind="primary" size="lg" icon="backpack" className="w-full" onClick={linkToWallet}>
            {reward.urgent ? words.seasonReward.linkWalletNow : words.linkWallet}
          </AppButton>
          <AppButton kind="quiet" className="w-full" onClick={popup.dismiss}>
            {words.later}
          </AppButton>
        </div>
      </div>
    </ShellWindow>
  );
};

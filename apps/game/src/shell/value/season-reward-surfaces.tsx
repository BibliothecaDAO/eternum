import "./season-reward.css";

import { formatDuration } from "@bibliothecadao/types";

import { Icon } from "@/ui/design-system/icon";
import { AppLink } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { WALLET_PATH } from "../profile/settings-route";
import { lordsTextOf } from "./ledger";
import { useCurrentSeasonReward } from "./season-reward-context";

export const RewardWaitingPill = () => {
  const reward = useCurrentSeasonReward();
  if (!reward || reward.status !== "waiting") return null;
  const left = formatDuration(reward.secondsLeft);
  return (
    <AppLink to={WALLET_PATH} className="reward-pill" data-reward-pill data-urgent={reward.urgent}>
      <Icon name="lords" size={16} />
      <span>{words.seasonReward.waiting(lordsTextOf(reward.lords))}</span>
      <span className="reward-pill__left">{`· ${left}`}</span>
    </AppLink>
  );
};

export const RewardWaitingBar = () => {
  const reward = useCurrentSeasonReward();
  if (!reward || reward.status !== "waiting") return null;
  const left = formatDuration(reward.secondsLeft);
  return (
    <AppLink to={WALLET_PATH} className="reward-phone-bar" data-reward-bar data-urgent={reward.urgent}>
      <span className="reward-phone-bar__lead">
        <Icon name="lords" size={18} />
        <span>{words.seasonReward.waitingCompact(lordsTextOf(reward.lords), left)}</span>
      </span>
      <span className="reward-phone-bar__cta">{words.seasonReward.linkAction}</span>
    </AppLink>
  );
};

export const RewardWaitingDot = ({ className }: { className: string }) => {
  const reward = useCurrentSeasonReward();
  if (!reward || reward.status !== "waiting") return null;
  return <span data-reward-dot className={`reward-dot ${className}`} />;
};

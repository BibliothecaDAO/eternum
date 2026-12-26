import { createContext, useContext } from "react";

interface SeasonRewardBase {
  seasonTitle: string;
}

interface PostedReward extends SeasonRewardBase {
  lords: bigint;
}

export type SeasonRewardState =
  | (SeasonRewardBase & {
      status: "unposted";
      wallet: string | null;
    })
  | (PostedReward & {
      status: "waiting";
      deadline: number;
      secondsLeft: number;
      urgent: boolean;
    })
  | (PostedReward & {
      status: "sending";
      wallet: string;
      deadline: number;
      secondsLeft: number;
      urgent: boolean;
    })
  | (PostedReward & {
      status: "paid";
      paidAt: number | null;
      wallet: string;
      transactionUrl: string | null;
    });

export const SeasonRewardContext = createContext<SeasonRewardState | null>(null);

export const SeasonRewardReadContext = createContext(true);

export const useCurrentSeasonReward = (): SeasonRewardState | null => useContext(SeasonRewardContext);

export const useIsSeasonRewardRead = (): boolean => useContext(SeasonRewardReadContext);

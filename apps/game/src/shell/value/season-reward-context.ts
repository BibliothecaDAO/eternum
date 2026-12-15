import { createContext, useContext } from "react";

interface SeasonRewardBase {
  seasonTitle: string;
}

export type SeasonRewardState =
  | (SeasonRewardBase & {
      status: "unposted";
      wallet: string | null;
    })
  | (SeasonRewardBase & {
      status: "waiting";
      deadline: number;
      secondsLeft: number;
      urgent: boolean;
    })
  | (SeasonRewardBase & {
      status: "sending";
      wallet: string;
      deadline: number;
      secondsLeft: number;
      urgent: boolean;
    })
  | (SeasonRewardBase & {
      status: "paid";
      lords: bigint;
      wallet: string;
      transactionUrl: string | null;
    });

export const SeasonRewardContext = createContext<SeasonRewardState | null>(null);

export const useCurrentSeasonReward = (): SeasonRewardState | null => useContext(SeasonRewardContext);

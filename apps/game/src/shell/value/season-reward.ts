import type { HeraldAspectRosterMember } from "@bibliothecadao/eternum/game-sync";
import type { GameRef } from "@bibliothecadao/eternum/shard";
import type { AspectId } from "@bibliothecadao/types";
import { whatsNewLine } from "@realms-world/identity";
import { RACE_CLAIM_WINDOW_SECONDS } from "@realms-world/value-ledger/codecs";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLocation } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { L2_CHAIN, L2_LEDGER_DEPLOYMENT_BLOCK } from "@/runtime/l2-rpc";
import { seeLine } from "@/ui/features/frontier/opening/opening-store";

import {
  type AspectSeasonGame,
  fetchWholeAspectRoster,
  gameRefOf,
  isAspectSeason,
  useDirectory,
  useSettledGames,
} from "../herald";
import { gameKey } from "../play/play-board";
import { readSeenResults } from "../play/seen-results";
import { hallTabAt } from "@/launcher/hall/hall-tabs";
import { PROFILE_PATH } from "../profile/settings-route";
import { endedSeasons, realmHomeOf, seasonTitle } from "../season";
import { seasonRealm } from "../season-pick";
import { isSeasonOne } from "../season-tab/archive/season-one";
import { resultsHref } from "../season-tab/results-link";
import { useAccountOpening } from "../standing-prompts";
import { environmentRaceRewards, type RacePayment } from "./ledger";
import { lordsWonIn, useSeasonPrizes } from "./season-prizes";
import type { SeasonRewardState } from "./season-reward-context";
import { useWallClockSeconds } from "../use-now";

export const URGENT_REWARD_WINDOW_SECONDS = 24 * 3600;

const CLOSED_STORAGE_PREFIX = "realms.reward-popup-closed.";

let warnedMissingRaceRewards = false;

export interface SeasonRewardLedgerRead {
  postedAt: number | null;
  closed: boolean;
  paid: { wallet: string; amount: bigint } | null;
  payment: RacePayment | null;
}

const PRIZE_STAGES = ["unposted", "waiting", "urgent"] as const;
type PrizeStage = (typeof PRIZE_STAGES)[number];

interface RewardPopupDismissal {
  stage: PrizeStage;
}

const prizeStageOf = (reward: SeasonRewardState | null): PrizeStage => {
  if (reward?.status !== "waiting") return "unposted";
  return reward.urgent ? "urgent" : "waiting";
};

const aspectOfRealm = (realm: { aspect: AspectId | null; realm_id: number }): AspectId | null =>
  realm.aspect ?? realmHomeOf(realm.realm_id).aspect;

export const deriveSeasonRewardState = (input: {
  seasonTitle: string;
  lords: bigint;
  payoutWallet: string | null;
  ledger: SeasonRewardLedgerRead | null;
  now: number;
  explorerUrl?: string;
}): SeasonRewardState | null => {
  if (input.ledger === null) return null;
  const explorer = input.explorerUrl ?? L2_CHAIN.explorer;
  const { seasonTitle, lords } = input;
  if (input.ledger.paid && input.ledger.paid.amount > 0n) {
    return {
      seasonTitle,
      status: "paid",
      paidAt: input.ledger.payment?.paidAt ?? null,
      lords: input.ledger.paid.amount,
      wallet: input.ledger.paid.wallet,
      transactionUrl: input.ledger.payment ? `${explorer}/tx/${input.ledger.payment.transactionHash}` : null,
    };
  }
  if (lords === 0n) return null;
  if (input.ledger.closed) return null;
  if (input.ledger.postedAt === null) return { seasonTitle, status: "unposted", wallet: input.payoutWallet };
  const deadline = input.ledger.postedAt + RACE_CLAIM_WINDOW_SECONDS;
  const secondsLeft = deadline - input.now;
  if (secondsLeft <= 0) return null;
  const urgent = secondsLeft < URGENT_REWARD_WINDOW_SECONDS;
  if (input.payoutWallet === null) {
    return {
      seasonTitle,
      lords,
      status: "waiting",
      deadline,
      secondsLeft,
      urgent,
    };
  }
  return {
    seasonTitle,
    lords,
    status: "sending",
    wallet: input.payoutWallet,
    deadline,
    secondsLeft,
    urgent,
  };
};

export const rewardWindowProgress = (secondsLeft: number): number => {
  const clamped = Math.max(0, Math.min(RACE_CLAIM_WINDOW_SECONDS, secondsLeft));
  return (clamped / RACE_CLAIM_WINDOW_SECONDS) * 100;
};

export const readRewardPopupDismissal = (seasonKey: string): RewardPopupDismissal | null => {
  try {
    const raw = window.sessionStorage.getItem(`${CLOSED_STORAGE_PREFIX}${seasonKey}`);
    if (!raw) return null;
    const { stage } = JSON.parse(raw) as { stage?: unknown };
    const known = PRIZE_STAGES.find((each) => each === stage);
    return known ? { stage: known } : null;
  } catch {
    return null;
  }
};

const writeRewardPopupDismissal = (seasonKey: string, dismissal: RewardPopupDismissal): void => {
  try {
    window.sessionStorage.setItem(`${CLOSED_STORAGE_PREFIX}${seasonKey}`, JSON.stringify(dismissal));
  } catch {}
};

export const awaitsWallet = (reward: SeasonRewardState): boolean =>
  reward.status === "waiting" || (reward.status === "unposted" && reward.wallet === null);

export const shouldShowRewardPopup = (
  reward: SeasonRewardState | null,
  dismissal: RewardPopupDismissal | null,
): boolean =>
  reward !== null &&
  awaitsWallet(reward) &&
  (dismissal === null || PRIZE_STAGES.indexOf(prizeStageOf(reward)) > PRIZE_STAGES.indexOf(dismissal.stage));

export const seasonEndLine = (seasonStartsAt: number): string => whatsNewLine(`season-${seasonStartsAt}`);

const awaitsPaymentDate = ({ paid, payment }: SeasonRewardLedgerRead): boolean =>
  paid !== null && (payment?.paidAt ?? null) === null;

export const isTerminalLedgerRead = (data: SeasonRewardLedgerRead | null | undefined, now: number): boolean => {
  if (data === null) return true;
  if (data === undefined || awaitsPaymentDate(data)) return false;
  if (data.closed || data.paid !== null) return true;
  if (data.postedAt !== null && now >= data.postedAt + RACE_CLAIM_WINDOW_SECONDS) return true;
  return false;
};

const isLedgerRead = (data: SeasonRewardLedgerRead | null | undefined): boolean =>
  data !== undefined && (data === null || !awaitsPaymentDate(data));

const readRaceLedger = async (
  chainId: string,
  seasonId: number,
  home: number,
): Promise<SeasonRewardLedgerRead | null> => {
  const reader = environmentRaceRewards();
  if (!reader) {
    if (import.meta.env.DEV && !warnedMissingRaceRewards) {
      warnedMissingRaceRewards = true;
      console.warn("raceRewards contract address is missing from the environment address book");
    }
    return null;
  }
  const [season, paid] = await Promise.all([
    reader.raceSeason(chainId, seasonId),
    reader.raceReward(chainId, seasonId, home),
  ]);
  const payment =
    paid && L2_LEDGER_DEPLOYMENT_BLOCK !== null
      ? await reader.racePayment(chainId, seasonId, home, L2_LEDGER_DEPLOYMENT_BLOCK).catch(() => null)
      : null;
  return {
    postedAt: season.posted ? season.postedAt : null,
    closed: season.closed,
    paid,
    payment,
  };
};

export const seasonRewardRosterKey = (chainId: string, gameId: number, aspect: AspectId) =>
  ["shell", "season-reward-roster", chainId, gameId, aspect] as const;

export const useSeasonRewardRoster = (ref: GameRef | null, aspect: AspectId | null) =>
  useQuery({
    queryKey:
      ref && aspect !== null
        ? seasonRewardRosterKey(ref.chainId, ref.gameId, aspect)
        : ["shell", "season-reward-roster", "none"],
    queryFn: ref && aspect !== null ? async () => (await fetchWholeAspectRoster(ref, aspect)).members : skipToken,
    staleTime: 60_000,
  });

export const useSeasonRewardLedger = (ref: GameRef | null, home: number | null) =>
  useQuery({
    queryKey:
      ref && home !== null
        ? seasonRewardLedgerKey(ref.chainId, ref.gameId, home)
        : ["shell", "season-reward-ledger", "none"],
    queryFn: ref && home !== null ? () => readRaceLedger(ref.chainId, ref.gameId, home) : skipToken,
    staleTime: 60_000,
  });

export const seasonRewardLedgerKey = (chainId: string, gameId: number, home: number) =>
  ["shell", "season-reward-ledger", chainId, gameId, home] as const;

export interface SeasonEnd {
  game: AspectSeasonGame;
  aspect: AspectId;
  member: HeraldAspectRosterMember | null;
  members: number;
  reward: SeasonRewardState | null;
  rewardRead: boolean;
}

export const useSeasonEnd = (): { end: SeasonEnd | null; isRead: boolean } => {
  const identity = useIdentitySession();
  const directory = useDirectory();
  const settled = useSettledGames();
  const signedIn = identity.status === "signed-in";
  const payoutWallet = signedIn ? payoutAddressOf(identity.session.user) : null;

  const candidate = signedIn
    ? (endedSeasons(directory.data?.games ?? [], settled.data ?? []).find(
        (game): game is AspectSeasonGame =>
          isAspectSeason(game) && !isSeasonOne(gameRefOf(game)) && seasonRealm(game) !== null,
      ) ?? null)
    : null;
  const realm = candidate ? seasonRealm(candidate) : null;
  const aspect = realm ? aspectOfRealm(realm) : null;
  const ref = candidate ? gameRefOf(candidate) : null;

  const rosterQuery = useSeasonRewardRoster(ref, aspect);
  const prizes = useSeasonPrizes(realm ? candidate : null).data;

  const ledgerQuery = useQuery({
    queryKey:
      ref && realm
        ? seasonRewardLedgerKey(ref.chainId, ref.gameId, realm.entity_id)
        : ["shell", "season-reward-ledger", "none"],
    queryFn: () => readRaceLedger(ref!.chainId, ref!.gameId, realm!.entity_id),
    enabled: ref !== null && realm !== null,
    refetchInterval: (query) => {
      const now = Math.floor(Date.now() / 1000);
      if (isTerminalLedgerRead(query.state.data, now)) return false;
      return payoutWallet !== null ? 15_000 : 60_000;
    },
  });

  const lords = prizes?.decided ? lordsWonIn(prizes) : 0n;
  const owed = lords > 0n;
  const ticking =
    candidate !== null &&
    owed &&
    ledgerQuery.data !== null &&
    ledgerQuery.data !== undefined &&
    !ledgerQuery.data.paid &&
    !ledgerQuery.data.closed &&
    ledgerQuery.data.postedAt !== null;
  const now = useWallClockSeconds(ticking);

  const areSeasonsRead = directory.data !== undefined && settled.data !== undefined && settled.isOwnRead;
  if (!candidate || !realm || aspect === null) return { end: null, isRead: areSeasonsRead };
  const isRead = areSeasonsRead && rosterQuery.data !== undefined && isLedgerRead(ledgerQuery.data);
  if (!rosterQuery.data) return { end: null, isRead };
  const end: SeasonEnd = {
    game: candidate,
    aspect,
    member: rosterQuery.data.find((row) => Number(row.entity_id) === realm.entity_id) ?? null,
    members: rosterQuery.data.length,
    rewardRead: prizes !== undefined && prizes?.decided !== false && (!owed || ledgerQuery.data !== undefined),
    reward: deriveSeasonRewardState({
      seasonTitle: seasonTitle(candidate),
      lords,
      payoutWallet,
      ledger: ledgerQuery.data ?? null,
      now,
    }),
  };
  return { end, isRead };
};

const useTellsSeasonEnd = (end: SeasonEnd): boolean => {
  const opening = useAccountOpening();
  return (
    end.rewardRead &&
    !readSeenResults().has(gameKey(end.game)) &&
    opening !== null &&
    !opening.seen.has(seasonEndLine(end.game.clock.start_main_at))
  );
};

export const useSeasonEndPopup = (end: SeasonEnd): { open: boolean; dismiss: () => void } => {
  const location = useLocation();
  const { pathname } = location;
  const [closed, setClosed] = useState<RewardPopupDismissal | null>(null);
  const telling = useTellsSeasonEnd(end);
  const dismissal = closed ?? readRewardPopupDismissal(gameKey(end.game));
  const onWallet = pathname.endsWith(PROFILE_PATH) && hallTabAt(location) === "wallet";
  const onItsPage = onWallet || pathname === resultsHref(gameRefOf(end.game));
  const due = (telling && dismissal === null) || shouldShowRewardPopup(end.reward, dismissal);
  return {
    open: due && !onItsPage,
    dismiss: () => {
      const dismissal = { stage: prizeStageOf(end.reward) };
      writeRewardPopupDismissal(gameKey(end.game), dismissal);
      setClosed(dismissal);
      void seeLine(seasonEndLine(end.game.clock.start_main_at));
    },
  };
};

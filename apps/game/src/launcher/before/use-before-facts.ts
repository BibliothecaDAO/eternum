import { useNavigate } from "react-router-dom";

import { primeGameEntry } from "@/game-entry-preload";
import { isGameLive } from "@/runtime/world/directory";
import { entryHref } from "@/shell/game-links";
import type { PlayItem } from "@/shell/play/play-board";
import { usePlayFacts } from "@/shell/play/play-facts";
import { PREREGISTRATION } from "@/shell/play/preregistration-prizes";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { seasonTitle } from "@/shell/season";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { countdownLine } from "@/ui/design-system/kit/clock-chip";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { countdownParts, words } from "@/ui/design-system/kit/words";

import { useKeptOrder } from "../aspects/use-kept-order";
import { ISLANDS_PATH } from "../places-route";
import type { BeforeFacts } from "./before-screen";

const firstRehearsal = (items: readonly PlayItem[]): PlayItem | null =>
  items.find(({ game }) => isGameLive(game)) ?? items[0] ?? null;

export const useBeforeFacts = ({ askCode, askPrizes }: { askCode: () => void; askPrizes: () => void }) => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const { opening, board, gaps, now, signedIn, sessionStatus } = usePlayFacts();
  const signIn = sessionStatus === "anonymous" ? () => requestSignIn() : null;
  const { choice, window, isKept, registered, ask, failure, inviteRetry } = useKeptOrder(signIn);
  const known = board !== undefined && gaps.every(({ kind }) => kind === "failed");
  if (!opening) return { known, screen: null, window };

  const hasPrizes = opening.season === PREREGISTRATION.season;
  const item = board && firstRehearsal(board.rehearsals);
  const enter = ({ game }: PlayItem) => {
    primeGameEntry();
    if (signedIn) navigate(entryHref(game));
    else requestSignIn(entryHref(game));
  };
  const screen: BeforeFacts = {
    title: words.seasonNamed(opening.season),
    registered: registered === null ? null : words.preseason.count(registered),
    left: countdownParts(opening.startsAt - now),
    clock: countdownLine("starts", opening.startsAt, now),
    aspects: choice,
    opens: words.countdown.opens(words.formatUtcOpening(opening.startsAt, now)),
    isRegistered: isKept,
    line: isKept ? (hasPrizes ? words.preseason.friendTicket : null) : words.preseason.line,
    failure: failure
      ? { line: failureLine("season"), retry: failure.retry }
      : inviteRetry && { line: words.aspectStep.inviteUnread, retry: inviteRetry },
    lead: isKept
      ? { word: words.referrals.invite, href: REFERRALS_PATH, press: () => navigate(REFERRALS_PATH) }
      : { word: words.preseason.register, note: words.countdown.free, press: ask },
    prizes: hasPrizes ? askPrizes : null,
    rehearsal: item ? { word: seasonTitle(item.game), press: isGameLive(item.game) ? () => enter(item) : null } : null,
    askCode: signIn ?? askCode,
    back: { href: ISLANDS_PATH, press: () => navigate(ISLANDS_PATH) },
  };
  return { known, screen, window };
};

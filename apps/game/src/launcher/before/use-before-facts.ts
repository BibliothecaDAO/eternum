import { aspectName, aspects } from "@bibliothecadao/types";
import { useNavigate } from "react-router-dom";

import { primeGameEntry } from "@/game-entry-preload";
import { isGameLive } from "@/runtime/world/directory";
import { useAccountAhead } from "@/shell/play/account-ahead";
import { entryHref } from "@/shell/game-links";
import type { PlayItem } from "@/shell/play/play-board";
import { usePlayFacts } from "@/shell/play/play-facts";
import { PREREGISTRATION } from "@/shell/play/preregistration-prizes";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { seasonTitle } from "@/shell/season";
import { isRehearsal } from "@/shell/season-pick";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { keepPressedFaction } from "@/shell/sign-in/pressed-faction";
import { countdownLine } from "@/ui/design-system/kit/clock-line";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { countdownParts, words } from "@/ui/design-system/kit/words";

import { letFactionAnswerGo, useFactionAnswer } from "../aspects/faction-answer";
import { useKeptOrder } from "../aspects/use-kept-order";
import { gateInviteOf, offerOf } from "../invite/invite-facts";
import { useOpenedLink } from "../invite/use-opened-link";
import type { BeforeFacts } from "./before-screen";

export const useBeforeFacts = (arePrizesOpen: boolean) => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const { opening: ahead, board, gaps, now, signedIn, sessionStatus } = usePlayFacts();
  const link = useOpenedLink();
  const shared = link.status === "open" ? link.shared : null;
  const signIn = sessionStatus === "anonymous" ? () => requestSignIn() : null;
  const faction = useKeptOrder(shared && offerOf(shared), ahead);
  const { chosen, own, offered, registered, retry, inviteRetry } = faction;
  useAccountAhead(ahead !== null && own !== null ? faction.owner : null);
  const answer = useFactionAnswer(({ held }) => held);
  const held = answer?.owner === faction.owner ? answer : null;
  const isRefused = own !== null && held !== null && held.isRefused;
  const opening = held?.opening ?? ahead;
  const signInToJoin = () => {
    if (chosen !== null) keepPressedFaction(chosen);
    requestSignIn();
  };
  const join = signIn ? signInToJoin : faction.join;
  const known = !gaps.some(({ service, kind }) => service === "season" && kind === "pending");
  const doors = { pick: isRefused ? () => {} : faction.pick, signIn };
  if (!opening) return { known, facts: null, doors, isHeld: false };

  const hasPrizes = opening.season === PREREGISTRATION.season;
  const enter = ({ game }: PlayItem) => {
    primeGameEntry();
    if (signedIn) navigate(entryHref(game));
    else requestSignIn(entryHref(game));
  };
  const joins = own !== null && chosen !== null && chosen !== own ? aspectName(chosen) : null;
  const invites = { word: words.referrals.invite, href: REFERRALS_PATH, press: () => navigate(REFERRALS_PATH) };
  const facts: BeforeFacts = {
    title: words.seasonNamed(opening.season),
    registered: registered === null ? null : words.preseason.count(registered),
    countdown: isRefused
      ? null
      : { label: countdownLine("starts", opening.startsAt, now), left: countdownParts(opening.startsAt - now) },
    towers: aspects.map(({ id }) => ({
      aspectId: id,
      height: 0,
      finished: false,
      toCome: id === chosen ? "own" : "others",
    })),
    finishHeight: 1,
    hasCodes: true,
    chosen,
    own,
    members: faction.membersOf,
    invite: own === null ? gateInviteOf(offered, shared) : null,
    isLinkUnknown: link.status === "unknown",
    opens: isRefused ? null : words.countdown.opens(words.formatUtcOpening(opening.startsAt, now)),
    refusal: isRefused ? words.preseason.seasonOpened(aspectName(own)) : null,
    friendTicket: hasPrizes && !joins ? words.preseason.friendTicket : null,
    failure: retry
      ? { line: failureLine("season"), retry }
      : link.status === "failed"
        ? { line: failureLine("identity"), retry: link.retry }
        : inviteRetry && { line: words.aspectStep.inviteUnread, retry: inviteRetry },
    lead: isRefused
      ? { word: words.continue, press: () => letFactionAnswerGo(faction.owner) }
      : joins
        ? {
            word: words.preseason.changeFaction,
            note: [joins, words.preseason.stayRegistered].join(" · "),
            press: join,
          }
        : own !== null
          ? invites
          : {
              word: words.preseason.register,
              note: words.countdown.free,
              press: join,
              disabled: chosen === null || (retry !== null && join === null),
            },
    hasPrizes,
    arePrizesOpen,
    rehearsals: (board?.others ?? [])
      .filter(({ game }) => isRehearsal(game))
      .map((item) => ({
        key: item.key,
        word: seasonTitle(item.game),
        press: isGameLive(item.game) ? () => enter(item) : null,
      })),
  };
  return { known, facts, doors, isHeld: held !== null };
};

import { useNavigate } from "react-router-dom";

import { useOrderIntent } from "@/shell/play/order-intent";
import { usePlayFacts } from "@/shell/play/play-facts";
import { entryHref } from "@/shell/game-links";
import { directoryDay } from "@/shell/season";
import { chooseSeason } from "@/shell/season-pick";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { inviteFactsOf } from "../invite/invite-facts";
import { useOpenedLink } from "../invite/use-opened-link";
import { usePlaceFailure } from "../place-failure";
import { GAMES_PATH } from "../places-route";
import { usePlaceDoors } from "../use-place-doors";
import { usePurse } from "../use-purse";
import { useGuardAttack } from "./guard-attack";
import { homeNewsOf } from "./home-news";
import { preregistrationPlay } from "./home-play";
import type { HomeFacts } from "./home-screen";

export const useHomeFacts = (): HomeFacts => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const facts = usePlayFacts();
  const { games, signedIn, sessionStatus, now, opening, board } = facts;
  const season = chooseSeason(games, signedIn) ?? null;
  const own = signedIn ? season : null;
  const ways = usePlaceDoors();
  const { follow } = ways;
  const attack = useGuardAttack(own, now);
  const purse = usePurse();
  const failure = usePlaceFailure(facts);
  const link = useOpenedLink();
  const isInvited = sessionStatus === "anonymous" && (link.status === "loading" || link.status === "open");
  const chosenOrder = useOrderIntent().intent.data?.order ?? null;
  const isRegistered = chosenOrder !== null;
  const ahead =
    opening && season?.status !== "Live"
      ? preregistrationPlay({ season: opening.season, secondsLeft: opening.startsAt - now, isRegistered })
      : null;
  const isSeasonOver = !season && board?.lead?.verb === "results";
  const joinSeason = () => requestSignIn(season ? entryHref(season) : GAMES_PATH);
  return {
    ...ways,
    clock: season?.status === "Live" ? directoryDay(season, now) : undefined,
    purse,
    news: homeNewsOf({
      attack: attack && {
        ...attack,
        go: () => {
          attack.markSeen();
          navigate(attack.href);
        },
      },
    }),
    invite: link.status === "open" ? inviteFactsOf(link.shared) : null,
    isLinkUnknown: link.status === "unknown",
    failure: link.status === "failed" ? { line: failureLine("identity"), retry: link.retry } : failure,
    play: ahead
      ? { ...ahead, press: () => follow(ahead.href) }
      : isInvited
        ? { word: words.app.play, note: words.countdown.free, press: joinSeason }
        : isSeasonOver
          ? {
              word: words.app.results,
              note: null,
              href: ways.doors.season.href,
              press: () => follow(ways.doors.season.href),
            }
          : {
              word: words.app.play,
              note: null,
              href: GAMES_PATH,
              press: () => follow(GAMES_PATH),
            },
    doors: isInvited ? null : ways.doors,
  };
};

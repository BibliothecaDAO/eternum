import { useNavigate } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { useOwnName } from "@/shell/own-name";
import { useOrderIntent } from "@/shell/play/order-intent";
import { usePlayFacts } from "@/shell/play/play-facts";
import { entryHref } from "@/shell/game-links";
import { PROFILE_PATH, WALLET_PATH } from "@/shell/profile/settings-route";
import { seasonTitle } from "@/shell/season";
import type { DirectoryGame } from "@/shell/herald";
import { chooseSeason, ownGloryTier } from "@/shell/season-pick";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { useSeasonEnd } from "@/shell/value/season-reward";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { inviteFactsOf } from "../invite/invite-facts";
import { useOpenedLink } from "../invite/use-opened-link";
import { usePlaceFailure } from "../place-failure";
import { ISLANDS_PATH } from "../places-route";
import { usePlaceDoors } from "../use-place-doors";
import { usePurse } from "../use-purse";
import { useGuardAttack } from "./guard-attack";
import { homeNewsOf, prizeLineOf } from "./home-news";
import { preregistrationPlay } from "./home-play";
import type { HomeFacts } from "./home-screen";
import { useTodayQuest } from "./today-quest";

const usePlayer = (games: readonly DirectoryGame[]): HomeFacts["player"] => {
  const identity = useIdentitySession();
  const account = useAccountStore((state) => state.account?.address);
  const name = useOwnName();
  if (identity.status !== "signed-in") return null;
  const { user } = identity.session;
  return {
    name,
    portraitUrl: playerPortraitUrl(account, user.image) ?? null,
    tier: ownGloryTier(games),
  };
};

export const useHomeFacts = (): HomeFacts => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const facts = usePlayFacts();
  const { games, signedIn, sessionStatus, now, opening, board } = facts;
  const season = chooseSeason(games, signedIn) ?? null;
  const own = signedIn ? season : null;
  const ways = usePlaceDoors();
  const { follow } = ways;
  const quest = useTodayQuest(own, now);
  const attack = useGuardAttack(own, now);
  const end = useSeasonEnd();
  const player = usePlayer(games);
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
  const joinSeason = () => requestSignIn(season ? entryHref(season) : ISLANDS_PATH);
  return {
    ...ways,
    player,
    purse,
    signIn: sessionStatus === "anonymous" ? () => requestSignIn() : null,
    news: homeNewsOf({
      attack: attack && {
        ...attack,
        go: () => {
          attack.markSeen();
          navigate(attack.href);
        },
      },
      prize:
        end?.reward && !season
          ? {
              seasonTitle: seasonTitle(end.game),
              line: prizeLineOf(end.reward),
              open: () => navigate(WALLET_PATH),
            }
          : null,
      quest,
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
              href: ISLANDS_PATH,
              press: () => follow(ISLANDS_PATH),
            },
    doors: isInvited ? null : ways.doors,
    profileHref: PROFILE_PATH,
  };
};

import { useNavigate } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import type { DirectoryGame } from "@/shell/herald";
import { useOwnName } from "@/shell/own-name";
import { useOrderIntent } from "@/shell/play/order-intent";
import { usePlayFacts } from "@/shell/play/play-facts";
import { entryHref } from "@/shell/game-links";
import { PROFILE_PATH, SETTINGS_PATH, WALLET_PATH } from "@/shell/profile/settings-route";
import { seasonTitle } from "@/shell/season";
import { chooseSeason } from "@/shell/season-pick";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { useSeasonEnd } from "@/shell/value/season-reward";
import { placePicture } from "@/three/constants/kit-pictures";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { chatUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";

import { inviteFactsOf } from "../invite/invite-facts";
import { useOpenedLink } from "../invite/use-opened-link";
import { usePlaceFailure } from "../place-failure";
import { ISLANDS_PATH } from "../places-route";
import { useRaceRank } from "../race-rank";
import { usePurse } from "../use-purse";
import { useGuardAttack } from "./guard-attack";
import { homeNewsOf, prizeLineOf } from "./home-news";
import { orderShown, preregistrationPlay } from "./home-play";
import type { HomeFacts } from "./home-screen";
import { useTodayQuest } from "./today-quest";

const DOORS = {
  season: { iconUrl: placePicture("season"), word: words.desktopAppPlace.season, href: "/season" },
  shop: { iconUrl: placePicture("shop"), word: words.desktopAppPlace.shop, href: FRAGMENTS_PATH },
  skins: { iconUrl: placePicture("skins"), word: words.launcherHome.skins, href: COSMETICS_PATH },
  chat: { iconUrl: placePicture("chat"), word: words.chat.chat, href: "/chat" },
} as const satisfies HomeFacts["doors"];
const SETTINGS_DOOR = { iconUrl: placePicture("settings"), word: words.profile.settings, href: SETTINGS_PATH };

const usePlayer = (season: DirectoryGame | null): HomeFacts["player"] => {
  const identity = useIdentitySession();
  const account = useAccountStore((state) => state.account?.address);
  const rank = useRaceRank(season);
  const name = useOwnName();
  if (identity.status !== "signed-in") return null;
  const { user } = identity.session;
  return {
    name,
    portraitUrl: playerPortraitUrl(account, user.image) ?? null,
    rank,
  };
};

export const useHomeFacts = (): HomeFacts => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const facts = usePlayFacts();
  const { games, signedIn, sessionStatus, now, opening, board } = facts;
  const season = chooseSeason(games, signedIn) ?? null;
  const own = signedIn ? season : null;
  const unread = useRealtimeChatSelector(chatUnread);
  const quest = useTodayQuest(own, now);
  const attack = useGuardAttack(own, now);
  const end = useSeasonEnd();
  const player = usePlayer(own);
  const purse = usePurse();
  const failure = usePlaceFailure(facts);
  const link = useOpenedLink();
  const follow = (href: string) => navigate(href);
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
    player,
    order: orderShown(own, chosenOrder),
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
          ? { word: words.app.results, note: null, href: DOORS.season.href, press: () => follow(DOORS.season.href) }
          : {
              word: words.app.play,
              note: null,
              href: ISLANDS_PATH,
              press: () => follow(ISLANDS_PATH),
            },
    doors: isInvited ? null : { ...DOORS, chat: { ...DOORS.chat, count: signedIn ? unread : 0 } },
    settings: SETTINGS_DOOR,
    profileHref: PROFILE_PATH,
    follow,
  };
};

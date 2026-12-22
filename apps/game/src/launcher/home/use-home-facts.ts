import { aspects, formatShort, sharedWords } from "@bibliothecadao/types";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import { type DirectoryGame, gameRefOf, isAspectSeason, useAllAspectRosters } from "@/shell/herald";
import { type PlayFacts, usePlayFacts } from "@/shell/play/play-facts";
import { PROFILE_PATH, PROFILE_TAB_HASH, WALLET_PATH } from "@/shell/profile/settings-route";
import { directoryDay, seasonTitle } from "@/shell/season";
import { chooseSeason, seasonRealm } from "@/shell/season-pick";
import { mergeAspectRosters } from "@/shell/season-tab/glory-rows";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { holdingsOf } from "@/shell/value/holdings-pill";
import { lordsShortTextOf } from "@/shell/value/ledger";
import { useSeasonEnd } from "@/shell/value/season-reward";
import { useLordsBalance } from "@/shell/value/use-lords-balance";
import { usePayer } from "@/shell/value/use-payer";
import { failureLine, type Service } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatSelector } from "@/ui/features/social";
import { chatUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";

import { ISLANDS_PATH } from "../places-route";
import { useGuardAttack } from "./guard-attack";
import { homeNewsOf, prizeLineOf } from "./home-news";
import type { Door, HomeFacts } from "./home-screen";
import { useTodayQuest } from "./today-quest";

type Failure = { service: Service; error: unknown; retry: () => void };

const SEASON_DOOR: Door = { icon: "crown", word: words.desktopAppPlace.season, href: "/season" };
const SHOP_DOOR: Door = { icon: "shop", word: words.desktopAppPlace.shop, href: FRAGMENTS_PATH };
const SKINS_DOOR: Door = { icon: "realm-3", word: words.launcherHome.skins, href: COSMETICS_PATH };
const GAMES_DOOR: Door = { icon: "ship", word: words.launcherHome.games, href: ISLANDS_PATH };
const SETTINGS_DOOR: Door = {
  icon: "settings",
  word: words.profile.settings,
  href: `${PROFILE_PATH}${PROFILE_TAB_HASH.settings}`,
};
const CHAT_DOOR: Door = { icon: "chat", word: words.chat.chat, href: "/chat" };

const failedRead = ({ identityFailure, directory, gaps }: PlayFacts): Failure | null => {
  if (identityFailure) return { service: "identity", ...identityFailure };
  if (directory.isError) return { service: "directory", error: directory.error, retry: () => void directory.refetch() };
  return gaps.find((gap) => gap.kind === "failed") ?? null;
};

const useFailure = (facts: PlayFacts): HomeFacts["failure"] => {
  const failure = failedRead(facts);
  const { service, error } = failure ?? {};
  useEffect(() => {
    if (service) console.error("shell_read_failed", { service, error });
  }, [service, error]);
  return failure && { line: failureLine(failure.service), retry: failure.retry };
};

const useRacePlace = (season: DirectoryGame | null): string | null => {
  const realm = season ? seasonRealm(season) : null;
  const rosters = useAllAspectRosters(season && realm && isAspectSeason(season) ? gameRefOf(season) : null);
  const served = rosters.flatMap(({ data }, index) => (data ? [{ aspect: aspects[index]!.id, roster: data }] : []));
  if (!realm || served.length < aspects.length) return null;
  const own = mergeAspectRosters(served).rows.find(({ member }) => member.entity_id === String(realm.entity_id));
  return own ? words.launcherHome.place(own.rank) : null;
};

const usePlayer = (season: DirectoryGame | null): HomeFacts["player"] => {
  const identity = useIdentitySession();
  const account = useAccountStore((state) => state.account?.address);
  const place = useRacePlace(season);
  if (identity.status !== "signed-in") return null;
  const { user } = identity.session;
  return {
    name: user.name || words.app.you,
    portraitUrl: playerPortraitUrl(account, user.image) ?? null,
    place,
  };
};

const usePurse = (signedIn: boolean, games: readonly DirectoryGame[]): HomeFacts["purse"] => {
  const { payer } = usePayer();
  const { lords } = useLordsBalance(payer ?? null);
  const fragments = holdingsOf(games, null)?.fragments ?? null;
  if (!signedIn) return null;
  return {
    lords: lords === null ? null : lordsShortTextOf(lords),
    fragments: fragments === null ? null : formatShort(fragments),
  };
};

const dayLine = (season: DirectoryGame | null, now: number): string | null => {
  const day = season?.status === "Live" ? directoryDay(season, now).day : undefined;
  return season && day !== undefined ? words.launcherHome.gameDay(sharedWords.gameModeNames[season.mode], day) : null;
};

export const useHomeFacts = (): HomeFacts => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const facts = usePlayFacts();
  const { games, signedIn, sessionStatus, now } = facts;
  const season = chooseSeason(games, signedIn) ?? null;
  const own = signedIn ? season : null;
  const unread = useRealtimeChatSelector(chatUnread);
  const quest = useTodayQuest(own, now);
  const attack = useGuardAttack(own, now);
  const end = useSeasonEnd();
  const player = usePlayer(own);
  const purse = usePurse(signedIn, games);
  const failure = useFailure(facts);
  const follow = (href: string) => navigate(href);
  return {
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
    failure,
    play: { note: dayLine(season, now), href: ISLANDS_PATH },
    doors: [GAMES_DOOR, SEASON_DOOR, { ...CHAT_DOOR, count: signedIn ? unread : 0 }, SKINS_DOOR, SHOP_DOOR],
    settings: SETTINGS_DOOR,
    walletHref: WALLET_PATH,
    shopHref: FRAGMENTS_PATH,
    profileHref: PROFILE_PATH,
    follow,
  };
};

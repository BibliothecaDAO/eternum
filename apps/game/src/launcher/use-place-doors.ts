import { CHAT_PATH } from "@bibliothecadao/notifications";
import { formatOrdinal } from "@bibliothecadao/types";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { useAppChatPlace } from "@/shell/chat/app-chat-place";
import { useOwnName } from "@/shell/own-name";
import { COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import { usePlayFacts } from "@/shell/play/play-facts";
import { SETTINGS_PATH } from "@/shell/profile/settings-route";
import type { DirectoryGame } from "@/shell/herald";
import { chooseSeason, ownGloryTier } from "@/shell/season-pick";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import { placePicture } from "@/three/constants/kit-pictures";
import type { PlaceDoor } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { chatUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";

import { useNavigateOffTheGate } from "./gate/crossing";
import type { PlaceDoors } from "./place-frame";
import { useRaceRank } from "./race-rank";
import { useHasNewOffer } from "./shop/new-offers";
import { ABOUT_PATH, toggleAbout, useIsAboutOpen } from "./windows/about-open";
import { useInboxCount } from "./windows/inbox-gifts";
import { INBOX_PATH, toggleInbox, useInboxOpening } from "./windows/inbox-open";
import { closeDock } from "./windows/launcher-chat";
import { useLeaveWindow } from "./windows/leave-window";

const DOORS = {
  skins: { iconUrl: placePicture("skins"), word: words.placeBar.skins, href: COSMETICS_PATH },
  season: { iconUrl: placePicture("season"), word: words.placeBar.season, href: "/season" },
  shop: { iconUrl: placePicture("shop"), word: words.placeBar.shop, href: FRAGMENTS_PATH },
  chat: { iconUrl: placePicture("chat"), word: words.placeBar.chat, href: CHAT_PATH },
  about: { iconUrl: placePicture("about"), word: words.placeBar.about, href: ABOUT_PATH },
} as const satisfies PlaceDoors["doors"];
const SETTINGS: PlaceDoor = {
  iconUrl: placePicture("settings"),
  word: words.profile.settings,
  href: SETTINGS_PATH,
};

const INBOX: PlaceDoor = { iconUrl: placePicture("inbox"), word: words.inbox.title, href: INBOX_PATH };

const usePlayer = (games: readonly DirectoryGame[]): PlaceDoors["player"] => {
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

export const usePlaceDoors = (): PlaceDoors => {
  const navigate = useNavigateOffTheGate();
  const leaveWindow = useLeaveWindow();
  const requestSignIn = useRequestSignIn();
  const { games, signedIn, sessionStatus } = usePlayFacts();
  const own = signedIn ? (chooseSeason(games, signedIn) ?? null) : null;
  const rank = useRaceRank(own);
  const hasNewOffer = useHasNewOffer(own);
  const isAboutOpen = useIsAboutOpen();
  const isChatOpen = useAppChatPlace(({ shown }) => shown > 0);
  const unread = useRealtimeChatSelector(chatUnread);
  const waiting = useInboxCount();
  const isInboxOpen = useInboxOpening() !== null;
  return {
    doors: {
      ...DOORS,
      shop: { ...DOORS.shop, news: hasNewOffer ? words.launcherHome.newOffer : undefined },
      chat: { ...DOORS.chat, count: signedIn ? unread : 0, isOpen: isChatOpen },
      about: { ...DOORS.about, isOpen: isAboutOpen },
    },
    settings: SETTINGS,
    inbox: { ...INBOX, count: waiting.gifts + waiting.news, isOpen: isInboxOpen },
    rank: rank ? formatOrdinal(rank) : null,
    player: usePlayer(games),
    signIn: sessionStatus === "anonymous" ? () => requestSignIn() : null,
    follow: (href) => {
      if (href === ABOUT_PATH) return toggleAbout();
      if (href === INBOX_PATH) return toggleInbox(waiting.gifts === 0 && waiting.news > 0 ? "news" : "gifts");
      if (href === CHAT_PATH && isChatOpen) return leaveWindow();
      if (href.startsWith(FRAGMENTS_PATH)) closeDock();
      navigate(href);
    },
  };
};

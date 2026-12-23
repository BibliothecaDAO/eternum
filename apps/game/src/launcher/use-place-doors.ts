import { formatOrdinal } from "@bibliothecadao/types";
import { useNavigate } from "react-router-dom";

import { COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import { orderShown, useOrderIntent } from "@/shell/play/order-intent";
import { usePlayFacts } from "@/shell/play/play-facts";
import { SETTINGS_PATH } from "@/shell/profile/settings-route";
import { chooseSeason } from "@/shell/season-pick";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import { placePicture } from "@/three/constants/kit-pictures";
import type { PlaceDoor } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { chatUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";

import type { PlaceDoors } from "./place-frame";
import { useRaceRank } from "./race-rank";

const DOORS = {
  skins: { iconUrl: placePicture("skins"), word: words.launcherHome.skins, href: COSMETICS_PATH },
  season: { iconUrl: placePicture("season"), word: words.desktopAppPlace.season, href: "/season" },
  shop: { iconUrl: placePicture("shop"), word: words.desktopAppPlace.shop, href: FRAGMENTS_PATH },
  chat: { iconUrl: placePicture("chat"), word: words.chat.chat, href: "/chat" },
} as const satisfies PlaceDoors["doors"];
const SETTINGS: PlaceDoor = {
  iconUrl: placePicture("settings"),
  word: words.profile.settings,
  href: SETTINGS_PATH,
};

export const usePlaceDoors = (): PlaceDoors => {
  const navigate = useNavigate();
  const { games, signedIn } = usePlayFacts();
  const own = signedIn ? (chooseSeason(games, signedIn) ?? null) : null;
  const rank = useRaceRank(own);
  const unread = useRealtimeChatSelector(chatUnread);
  const chosenOrder = useOrderIntent().intent.data?.order ?? null;
  return {
    doors: {
      ...DOORS,
      season: { ...DOORS.season, line: rank ? formatOrdinal(rank) : undefined },
      chat: { ...DOORS.chat, count: signedIn ? unread : 0 },
    },
    settings: SETTINGS,
    order: orderShown(own, chosenOrder),
    follow: (href) => navigate(href),
  };
};

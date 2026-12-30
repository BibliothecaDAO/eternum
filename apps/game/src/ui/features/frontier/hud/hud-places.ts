import { formatAmount } from "@bibliothecadao/types";
import { useHudLayout, useHudTablet } from "@/hooks/helpers/use-compact-hud";
import type { IconMeaning } from "@/ui/design-system/icon";

import { usePartShown } from "../opening/opening-context";
import { words } from "@/ui/design-system/kit/words";
import { type HudFrame, useHudFrame } from "@/ui/layouts/hud-for";

export type HudNavForm = "phone" | "tablet" | "desktop";

export const chatAndFeed = () => `${words.chatWord} · ${words.events.feed}`;

export const channelBadge = (messages: number, stories = 0) => {
  const count = messages + stories;
  if (!count) return undefined;
  return { word: formatAmount(count), label: stories ? words.unreadUpdates(count) : words.unreadChatMessages(count) };
};

export const feedInBar = (form: HudNavForm): boolean => form !== "phone";

export const useHudNavForm = (): HudNavForm => {
  const layout = useHudLayout();
  const tablet = useHudTablet();
  return layout === "desktop" ? "desktop" : tablet ? "tablet" : "phone";
};

type HudPlaceKey = "research" | "season" | "feed" | "chat";

interface HudPlaceItem {
  key: HudPlaceKey;
  label: string;
  icon: IconMeaning;
  ariaLabel: string;
  count?: number;
  countLabel?: string;
  countTone?: "good";
}

interface HudPlacesState {
  researchReady?: boolean;
  feedUnread: number;
  chatUnread: number;
  chatOpen?: boolean;
}

export const FEED_PLACE = {
  key: "feed",
  get label() {
    return words.events.feed;
  },
  icon: "chronicles",
} as const;

const BOARD_PLACE_WORDS = {
  get frontier() {
    return words.seasonWord;
  },
  get blitz() {
    return words.standings;
  },
} as const satisfies Record<HudFrame, string>;

const hudPlaces = (frame: HudFrame) =>
  [
    { key: "research", label: words.research, icon: "research" },
    { key: "season", label: BOARD_PLACE_WORDS[frame], icon: "crown" },
    FEED_PLACE,
    { key: "chat", label: words.chatWord, icon: "chat" },
  ] as const satisfies readonly { key: HudPlaceKey; label: string; icon: IconMeaning }[];

export const useHudPlaces = (state: HudPlacesState): HudPlaceItem[] =>
  resolveHudPlaces(state, usePartShown("research"), useHudFrame());

export const feedPlaceDot = (feedUnread: number): string | undefined =>
  feedUnread > 0 ? words.unreadFeedEvents(feedUnread) : undefined;

const resolveHudPlaces = (
  { researchReady, feedUnread, chatUnread, chatOpen = false }: HudPlacesState,
  researchOpen: boolean,
  frame: HudFrame,
): HudPlaceItem[] =>
  hudPlaces(frame).flatMap((place): HudPlaceItem[] => {
    switch (place.key) {
      case "research":
        return researchReady !== undefined && researchOpen
          ? [
              {
                ...place,
                ariaLabel: place.label,
                count: researchReady ? 1 : undefined,
                countLabel: words.researchAvailable,
                countTone: "good",
              },
            ]
          : [];
      case "season":
        return [{ ...place, ariaLabel: place.label }];
      case "feed":
        return [
          {
            ...place,
            ariaLabel: place.label,
            count: feedUnread > 0 ? feedUnread : undefined,
            countLabel: feedPlaceDot(feedUnread),
          },
        ];
      case "chat":
        return [
          {
            ...place,
            ariaLabel: place.label,
            count: !chatOpen && chatUnread > 0 ? chatUnread : undefined,
            countLabel: chatUnread > 0 ? words.unreadChatMessages(chatUnread) : undefined,
          },
        ];
    }
  });

import { useState } from "react";

import { useCoarseNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { words } from "@/ui/design-system/kit/words";
import type { FeedLens } from "@/ui/features/event-feed/event-stories";
import { ChatPlace } from "@/launcher/windows/chat-frame";
import { matchLook } from "@/three/game-ui/match-look";
import { feedBody, feedSheet, type FeedView } from "@/ui/features/event-feed/feed-screen";
import { useFeedStories } from "@/ui/features/event-feed/quick-feed";
import { useToldStories } from "@/ui/features/event-feed/told-stories";
import { useRacesAspects } from "@/ui/features/frontier/aspect/races-aspects";

import { useFrameSheet } from "../use-frame-sheet";

const useLiveFeed = (onClose: () => void) => {
  const [lens, setLens] = useState<FeedLens>("all");
  const racesAspects = useRacesAspects();
  const { stories, isError, retry } = useFeedStories(lens);
  return useFeedView(stories, {
    failed: isError ? { retry } : null,
    lens: racesAspects ? { chosen: lens, choose: setLens } : null,
    close: onClose,
  });
};

export const FeedInChat = ({ onClose }: { onClose: () => void }) => {
  const view = useLiveFeed(onClose);
  return (
    <ChatPlace
      content={{
        title: words.events.feed,
        close: onClose,
        feed: ({ width, height, phone }) => feedBody(view, { width, height, look: matchLook("frontier", phone) }),
        list: () => [],
        foot: () => [],
      }}
    />
  );
};

export const FrontierFeed = ({ onClose }: { onClose: () => void }) => {
  useStandingFeed(useLiveFeed(onClose));
  return null;
};

const useFeedView = (
  stories: readonly ProcessedStoryEvent[],
  given: Pick<FeedView, "failed" | "lens" | "close">,
): FeedView => {
  return {
    ...given,
    stories: useToldStories(stories),
    now: useCoarseNowSeconds(10),
    desktop: useHudLayout() === "desktop",
  };
};

export const useFeedSheet = (
  stories: readonly ProcessedStoryEvent[],
  given: Pick<FeedView, "failed" | "lens" | "close">,
) => useStandingFeed(useFeedView(stories, given));

const useStandingFeed = (view: FeedView) => {
  useFrameSheet({ label: words.events.feed, close: view.close, build: (space) => feedSheet(view, space) });
};

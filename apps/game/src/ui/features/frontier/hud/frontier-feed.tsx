import { useState } from "react";

import { useCoarseNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { words } from "@/ui/design-system/kit/words";
import type { FeedLens } from "@/ui/features/event-feed/event-stories";
import { feedSheet, type FeedView } from "@/ui/features/event-feed/feed-screen";
import { useFeedStories } from "@/ui/features/event-feed/quick-feed";
import { useToldStories } from "@/ui/features/event-feed/told-stories";
import { useRacesAspects } from "@/ui/features/frontier/aspect/races-aspects";

import { useFrameSheet } from "../use-frame-sheet";

export const FrontierFeed = ({ onClose }: { onClose: () => void }) => {
  const [lens, setLens] = useState<FeedLens>("all");
  const racesAspects = useRacesAspects();
  const { stories, isError, retry } = useFeedStories(lens);
  useFeedSheet(stories, {
    failed: isError ? { retry } : null,
    lens: racesAspects ? { chosen: lens, choose: setLens } : null,
    close: onClose,
  });
  return null;
};

export const useFeedSheet = (
  stories: readonly ProcessedStoryEvent[],
  given: Pick<FeedView, "failed" | "lens" | "close">,
): void => {
  const view: FeedView = {
    ...given,
    stories: useToldStories(stories),
    now: useCoarseNowSeconds(10),
    desktop: useHudLayout() === "desktop",
  };
  useFrameSheet({ label: words.events.feed, close: given.close, build: (space) => feedSheet(view, space) });
};

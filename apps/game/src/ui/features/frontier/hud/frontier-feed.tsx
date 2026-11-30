import { HudNotice, HudPage } from "@/ui/design-system/kit/hud-elements";
import { EVENTS_WORDS } from "@/ui/design-system/kit/words";
import { type FeedLens } from "@/ui/features/event-feed/event-stories";
import { FeedLensSwitch } from "@/ui/features/event-feed/events-filter-switch";
import { FeedLine, FeedRuleLine } from "@/ui/features/event-feed/feed-line";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { useFeedStories } from "@/ui/features/event-feed/quick-feed";
import { useRacesAspects } from "@/ui/features/frontier/aspect/races-aspects";
import { useState } from "react";

export const FrontierFeed = ({ onClose }: { onClose: () => void }) => {
  const [lens, setLens] = useState<FeedLens>("all");
  const racesAspects = useRacesAspects();
  return (
    <HudPage
      label={EVENTS_WORDS.feed}
      icon="chronicles"
      cue={racesAspects ? <FeedLensSwitch lens={lens} onLens={setLens} /> : undefined}
      onClose={onClose}
      bodyClassName="overflow-x-hidden scrollbar-thin"
    >
      <FeedStories lens={lens} />
    </HudPage>
  );
};

/** What the lens shows, newest first, each action once; the player's own rows in gold. */
const FeedStories = ({ lens }: { lens: FeedLens }) => {
  const events = useFeedStories(lens);
  if (events.isError) return <HudNotice tone="bad" line={EVENTS_WORDS.failed} retry={events.retry} />;
  if (events.stories.length === 0) return <p className="text-hud-label text-hud-muted">{EVENTS_WORDS.nothingYet}</p>;
  return (
    <div data-feed-list className="flex flex-col divide-y divide-hud-divider">
      {events.stories.map((event) => (
        <FrontierFeedLine key={event.id} story={event} />
      ))}
    </div>
  );
};

export const FrontierFeedLine = ({ story }: { story: ProcessedStoryEvent }) =>
  useHudLayout() === "desktop" ? <FeedLine story={story} /> : <FeedRuleLine story={story} />;

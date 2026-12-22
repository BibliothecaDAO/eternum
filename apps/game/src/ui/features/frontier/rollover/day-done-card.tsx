import "./day-done.css";

import { useMemo } from "react";

import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { Icon } from "@/ui/design-system/icon";
import { HudActions, HudButton, HudNotice, HudPanel } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

import { oneStoryPerAction } from "../../event-feed/event-stories";
import { FeedLine } from "../../event-feed/feed-line";
import { useToldStories } from "../../event-feed/told-stories";
import type { DayClock } from "../hud/day-clock";
import { DayGains, type DayGainsReading } from "../log/day-gains";
import type { DayHistory } from "../log/player-day";

const DAY_LINES = 3;

export const DayDoneCard = ({
  endedDay,
  clock,
  gains,
  history,
  stories,
  onRetry,
  onShare,
  onContinue,
}: {
  endedDay: number;
  clock: Pick<DayClock, "day">;
  gains: DayGainsReading;
  history: Exclude<DayHistory, "waiting">;
  stories: readonly ProcessedStoryEvent[];
  onRetry: () => void;
  onShare?: () => void;
  onContinue: () => void;
}) => (
  <HudPanel
    label={`${words.day} ${endedDay} ${words.dayDoneWord}`}
    collapsible={false}
    className="day-done"
    bodyClassName="flex flex-col gap-3 overflow-y-auto p-5"
  >
    <header className="day-done__head">
      <Icon name="calendar" size={56} />
      <h2 className="day-done__title">
        {words.day} {endedDay} {words.dayDoneWord}
      </h2>
    </header>
    <DayGains gains={gains} />
    {history === "short" && <HudNotice line={words.dayTotalsUnknown} />}
    {history === "failed" && <HudNotice tone="bad" line={words.dayTotalsUnknown} retry={onRetry} />}
    <DayLines stories={stories} />
    <HudActions className="day-done__actions">
      {onShare && (
        <HudButton kind="secondary" icon="share" onClick={onShare}>
          {words.dayShare.share}
        </HudButton>
      )}
      <HudButton kind="primary" icon="play" data-day-continue="" onClick={onContinue}>
        {clock.day !== undefined ? words.dayDone.beginDay(clock.day) : words.continue}
      </HudButton>
    </HudActions>
  </HudPanel>
);

const DayLines = ({ stories }: { stories: readonly ProcessedStoryEvent[] }) => {
  const lines = useMemo(() => oneKindEach(oneStoryPerAction(stories).reverse()).slice(0, DAY_LINES), [stories]);
  return lines.length === 0 ? null : <ToldLines stories={lines} />;
};

const ToldLines = ({ stories }: { stories: readonly ProcessedStoryEvent[] }) => {
  const told = useToldStories(stories);
  return (
    <div data-day-lines className="day-done__lines">
      {told.map((line) => (
        <FeedLine key={line.story.event_id} told={line} />
      ))}
    </div>
  );
};

const oneKindEach = (stories: readonly ProcessedStoryEvent[]) =>
  stories.filter((story, index) => stories.findIndex((other) => other.story === story.story) === index);

import { HudBanner, HudChip } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { useNowMs } from "@/hooks/helpers/use-block-timestamp";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useEventsFilter } from "@/hooks/store/use-events-filter-store";
import { type ProcessedStoryEvent, useStoryReads } from "@/hooks/store/use-story-events-store";
import { configManager } from "@bibliothecadao/eternum";
import { sharedWords, TickIds } from "@bibliothecadao/types";

import { useEffect, useMemo, useState } from "react";
import { orderHeadlineFeed, useHeadlineFeedStore } from "../news-headlines/headline-feed-store";
import { HeadlineLine } from "../news-headlines/headline-line";
import type { ThemedHeadlineType } from "../news-headlines/headline-types";
import { useEventFeedStore } from "./event-feed-store";
import {
  type EventsFilter,
  eventsReads,
  type FeedLens,
  feedReads,
  selectEventStories,
  selectFeedStories,
} from "./event-stories";
import { FeedRowLine, headlineIcon, ToastRow } from "./feed-row-line";

/** How many rows the Events strip shows: the owner's three. */
const STRIP_ROWS = 3;

/**
 * The strip: the client's toasts, then the game's three newest stories through the player's filter. With neither it
 * says so, so a filter the player picks answers even before anything it holds has happened.
 */
export const QuickFeedRows = () => {
  const { stories } = useEventsFeed();
  return (
    <>
      <FeedToasts />
      {stories.slice(0, STRIP_ROWS).map((event) => (
        <FeedRowLine key={event.id} event={event} />
      ))}
      {stories.length === 0 && (
        <p className="hidden text-hud-label text-hud-muted only:block">{words.events.nothingYet}</p>
      )}
    </>
  );
};

export function useFeedStories(lens: FeedLens) {
  const { data, queries } = useStoryReads(feedReads(lens));
  const stories = useMemo(() => selectFeedStories(data, lens), [data, lens]);
  const failed = queries.filter((query) => query.isError);
  const retry = () => failed.forEach((query) => void query.refetch());
  return { stories, isError: failed.length > 0, retry };
}

/**
 * Events' stories through the player's filter (or a filter the caller holds: the unread count's Important), newest
 * first, read by what the filter shows: the strip shows the first three, the Log them all.
 */
export function useEventsFeed(lens?: EventsFilter) {
  const address = useAccountStore((state) => state.account?.address ?? null);
  const [chosen] = useEventsFilter();
  const filter = lens ?? chosen;
  const { data, queries } = useStoryReads(eventsReads(filter, address));
  const stories = useMemo(() => selectEventStories(data, filter, address), [data, filter, address]);
  const failed = queries.filter((query) => query.isError);
  const retry = () => failed.forEach((query) => void query.refetch());
  return { stories, filter, address, isError: failed.length > 0, retry };
}

/** Stories that arrived since the log was last open; zero while it is open. */
export function useUnreadFeedCount(stories: ProcessedStoryEvent[], logOpen: boolean): number {
  const [seen, setSeen] = useState(() => ({ logOpen, at: Date.now() }));
  // Opening or closing the log marks every story it holds as seen.
  if (seen.logOpen !== logOpen) {
    setSeen({ logOpen, at: Math.max(seen.at, ...stories.map((event) => event.timestampMs)) });
  }
  return logOpen ? 0 : stories.filter((event) => event.timestampMs > seen.at).length;
}

/**
 * What the player must not miss (Important) that arrived since the Log or Feed was last open, whichever lens they read
 * there; zero while it is open. Events' Log button, a phone's Log tab and Frontier's Feed place each show it.
 */
export const useUnreadImportantCount = (open: boolean): number =>
  useUnreadFeedCount(useEventsFeed("important").stories, open);

export const UnreadFeedBadge = ({ count }: { count: number }) =>
  count > 0 ? (
    <span aria-label={words.events.unread}>
      <HudChip>{count}</HudChip>
    </span>
  ) : null;

/** The game's capture headlines: a story tells each capture, so only the other milestones show as toasts. */
const TOLD_BY_STORIES = new Set<ThemedHeadlineType>(["hyper-capture", "realm-fall"]);

export const FeedToasts = () => {
  const notices = useLiveNotices();
  const nowMs = useNowMs();
  const headlines = useHeadlineFeedStore((state) => state.headlines);
  const milestone = orderHeadlineFeed(headlines, nowMs, Number(configManager.getTick(TickIds.Armies))).pinned.find(
    (headline) => !TOLD_BY_STORIES.has(headline.type),
  );
  const notice = notices[0];
  if (notice)
    return (
      <ToastRow
        icon={noticeIcon(notice.kind)}
        tone={NOTICE_TONES[notice.kind]}
        text={notice.title}
        place={notice.location ?? null}
      />
    );
  if (!milestone) return null;
  return (
    <ToastRow
      icon={headlineIcon(milestone.type)}
      text={<HeadlineLine parts={milestone.description} />}
      place={milestone.location ?? null}
    />
  );
};

export const NoticeCard = () => {
  const notice = useLiveNotices()[0];
  return notice ? <NoticeCardView key={notice.id} notice={notice} /> : null;
};

export const NoticeCardView = ({
  notice,
}: {
  notice: { kind: NoticeKind; title: string; description?: string; ttlMs: number };
}) => (
  <HudBanner
    tone={NOTICE_TONES[notice.kind]}
    icon={noticeIcon(notice.kind)}
    eyebrow={sharedWords.alerts.cards.notice[NOTICE_KICKERS[notice.kind]]}
    title={notice.title}
    line={notice.description}
    ceremony={{ lastsMs: notice.ttlMs }}
  />
);

const NOTICE_KICKERS = {
  info: "news",
  success: "done",
  error: "refused",
  warning: "warning",
} as const satisfies Record<NoticeKind, keyof typeof sharedWords.alerts.cards.notice>;

/** The notices still within their time, newest first; the list redraws as the next one's time ends. */
const useLiveNotices = () => {
  const notices = useEventFeedStore((state) => state.notices);
  const [now, setNow] = useState(Date.now);
  const live = notices.filter((notice) => now - notice.at < notice.ttlMs);
  const nextEnd = Math.min(...live.map((notice) => notice.at + notice.ttlMs));
  useEffect(() => {
    if (!Number.isFinite(nextEnd)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, nextEnd - Date.now()));
    return () => window.clearTimeout(timer);
  }, [nextEnd]);
  useEffect(() => {
    setNow(Date.now());
  }, [notices]);
  return live;
};

type NoticeKind = "info" | "success" | "error" | "warning";

const noticeIcon = (kind: NoticeKind) =>
  kind === "error" || kind === "warning"
    ? ("warning" as const)
    : kind === "success"
      ? ("check" as const)
      : ("info" as const);

/** A notice's tone: a refusal bad, a warning warn, a success good, news none. */
const NOTICE_TONES: Record<NoticeKind, "good" | "bad" | "warn" | undefined> = {
  info: undefined,
  success: "good",
  error: "bad",
  warning: "warn",
};

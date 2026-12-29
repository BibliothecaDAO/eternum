import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import type { UiParagraphPart } from "@/three/ui/parts/paragraph";
import { kitOf } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import { tintOf, type UiTint } from "@/three/ui/ui-look";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { storyMeaning } from "@/ui/design-system/domain-icon-meaning";
import { aspectMeaning, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { type Rank, words } from "@/ui/design-system/kit/words";
import { computeDateSeparators } from "@/ui/features/social/realtime-chat/model/message-grouping";
import { rankGem } from "@/ui/features/frontier/army/army-parts";
import { FEED_PLACE } from "@/ui/features/frontier/hud/hud-places";
import {
  aspectName,
  aspects,
  formatClockTime,
  formatShortDuration,
  rankedText,
  sharedWords,
} from "@bibliothecadao/types";

import type { FeedLens } from "./event-stories";
import type { ToldPart, ToldStory } from "./told-stories";

export interface FeedView {
  stories: readonly ToldStory[];
  failed: { retry: () => void } | null;
  lens: { chosen: FeedLens; choose: (lens: FeedLens) => void } | null;
  now: number;
  desktop: boolean;
  close: () => void;
}

const PICTURE = 16;
const GEM = 20;
const ROW_AIR = 12;
const LENS_GAP = 8;
const OUTCOME_TINTS = { good: "good", bad: "bad", neutral: "muted" } as const;

export const feedSheet = (view: FeedView, space: FrameSpace): UiBox => {
  const lenses = view.lens ? lensTabs(view.lens, space.look) : undefined;
  const standing = feedFrame(view, space, [column([lenses, column([])], { gap: LENS_GAP })]);
  const room = space.height - heightWithin(standing, space.width);
  return feedFrame(view, space, [column([lenses, storiesOf(view, space.look, room)], { gap: LENS_GAP })]);
};

const feedFrame = (view: FeedView, { look, width, height }: FrameSpace, body: readonly UiNode[]): UiBox => {
  const lens = view.lens?.chosen ?? "all";
  return kitOf(look).frame({
    title: words.events.feed,
    banner: {
      eyebrow: lens === "all" ? sharedWords.gameModeNames[look.mode] : aspectName(lens),
      painting: "frontier-mist",
      artUrl: iconUrl(lens === "all" ? FEED_PLACE.icon : aspectMeaning(lens), 256),
    },
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body,
  });
};

const lensTabs = ({ chosen, choose }: NonNullable<FeedView["lens"]>, look: HudLook): UiBox =>
  kitOf(look).tabs<FeedLens>({
    phone: true,
    label: words.events.lens,
    chosen,
    choose,
    choices: [
      {
        key: "all",
        label: words.events.feedAll,
        narrow: true,
        iconUrl: iconUrl(FEED_PLACE.icon),
        tip: words.events.feedAllTip,
      },
      ...aspects.map(({ id, name }) => ({
        key: id,
        label: name,
        iconUrl: iconUrl(aspectMeaning(id)),
        tip: words.events.feedAspectTip(name),
      })),
    ],
  });

const storiesOf = (view: FeedView, look: HudLook, room: number): UiNode => {
  const { failed, stories } = view;
  if (failed)
    return kitOf(look).notice({
      tint: "bad",
      line: words.events.failed,
      urgent: true,
      action: kitOf(look).button(words.tryAgain, failed.retry),
    });
  if (stories.length === 0) return kitOf(look).notice({ tint: "muted", line: words.events.nothingYet });
  const rowHeight = 2 * look.type.body.line + look.type.label.line + ROW_AIR;
  const days = computeDateSeparators(stories.map(({ story }) => ({ createdAt: new Date(story.timestampMs) })));
  return kitOf(look).list({
    key: "feed",
    bare: true,
    entries: stories,
    rowHeight,
    visibleRows: Math.max(1, room / rowHeight),
    lineOver: (index) => days.get(index),
    rowOf: (told) => storyRow(told, view, look),
  });
};

const storyRow = (told: ToldStory, { now, desktop }: FeedView, look: HudLook) => {
  const at = told.story.timestampMs / 1000;
  const when = desktop ? formatClockTime(at) : formatShortDuration(Math.max(1, now - at));
  return { ...storyFace(told, look), detail: underLine(told, when, look) };
};

const underLine = ({ outcome }: ToldStory, when: string | undefined, { type, tone }: HudLook): UiBox | undefined =>
  outcome === undefined && when === undefined
    ? undefined
    : row(
        [
          outcome && text(outcome.word, type.labelStrong, tone[OUTCOME_TINTS[outcome.tone]], { lines: 1 }),
          when !== undefined && text(when, type.label, tone.muted, { lines: 1 }),
        ],
        { gap: 8 },
      );

export const storyFace = (told: ToldStory, look: HudLook) => {
  const { story, own, reward, open } = told;
  return {
    key: story.id,
    pictureUrl: iconUrl(storyMeaning(story.story)),
    title: toldLine(told, look),
    detail: underLine(told, undefined, look),
    end: [reward && rewardOf(reward, own, look)],
    press: open ?? undefined,
    attributes: { "data-feed-line": "", "data-story": story.story, ...(own && { "data-own": "" }) },
  };
};

const rewardOf = (
  { icon, name, amountText }: NonNullable<ToldStory["reward"]>,
  own: boolean,
  { type, tone }: HudLook,
): UiBox =>
  row([image(iconUrl(icon), PICTURE), text(amountText, type.labelStrong, own ? tone.gold : tone.ink)], {
    gap: 4,
    align: "center",
    element: { tag: "span", tip: name, attributes: { "data-feed-reward": "" } },
  });

export const toldLine = ({ parts }: Pick<ToldStory, "parts">, look: HudLook): UiBox =>
  kitOf(look).paragraph({
    lines: 2,
    parts: parts.flatMap((part, index) => {
      if (isPicture(part) && isName(parts[index + 1])) return [];
      const before = parts[index - 1];
      if (isName(part) && isPicture(before)) return [{ drawn: row([picture(before.picture), nameOf(part, look)]) }];
      return [drawnPart(part, look)];
    }),
  });

const isName = (part: ToldPart | undefined): part is Extract<ToldPart, { name: string }> =>
  typeof part === "object" && "name" in part;

export const isPicture = (part: ToldPart | undefined): part is Extract<ToldPart, { picture: IconMeaning }> =>
  typeof part === "object" && "picture" in part;

const nameOf = (part: Extract<ToldPart, { name: string }>, look: HudLook): UiNode =>
  text(part.name, look.type.strong, tintOf(look, nameTint(part, look)), { lines: 1 });

const drawnPart = (part: ToldPart, look: HudLook): UiParagraphPart => {
  if (typeof part === "string") return part;
  if ("name" in part) return { drawn: nameOf(part, look) };
  if ("picture" in part) return { drawn: picture(part.picture) };
  if ("seal" in part) return { drawn: sealMark() };
  return part.rank === 0 ? rankedText([part]) : { drawn: rankGem(look, part.rank as Exclude<Rank, 0>, GEM) };
};

const nameTint = ({ aspect, mine }: Extract<ToldPart, { name: string }>, look: HudLook): UiTint => {
  if (mine) return "good";
  return aspect === null ? "muted" : look.aspect[aspect];
};

const picture = (meaning: IconMeaning): UiNode =>
  row([image(iconUrl(meaning), PICTURE)], {
    pad: [0, 4, 0, 0],
    element: { tag: "span", attributes: { "data-icon": meaning } },
  });

const sealMark = (): UiNode => ({
  ...image(iconUrl("final-seal"), PICTURE),
  element: { tag: "span", label: words.shop.sealHolder, attributes: { role: "img", "data-seal-holder": "" } },
});

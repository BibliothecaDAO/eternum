import type { AspectId } from "@bibliothecadao/types";
import { createElement, useEffect, useState } from "react";

import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { useFramePart } from "@/hooks/use-frame-part";
import type { FramePart } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { useOpenFrames } from "@/ui/design-system/kit/open-frames";

import { closeQuestDock, useQuestDockOpen } from "../day/quest-dock";
import { emissaryScreen, lessonPictures } from "../tutorial/emissary-screen";
import { type LessonShown, useEmissaryLesson } from "../tutorial/use-emissary-lesson";
import type { SiteAlertOffer } from "./use-site-alert-offer";

interface OpeningNoticeProps {
  lesson: LessonShown | null;
  offer?: SiteAlertOffer;
  resume?: () => void;
}

export const OpeningNotice = (props: OpeningNoticeProps) =>
  createElement(LessonNotice, { ...props, key: props.lesson?.moment ?? null });

const LessonNotice = ({ lesson: shown, offer: made, resume }: OpeningNoticeProps) => {
  const lesson = useEmissaryLesson(shown);
  usePicturesAhead(lesson?.aspect ?? null);
  const isOnAPhone = useHudLayout() === "phone";
  const isSheetOpen = useOpenFrames().length > 0;
  const offer = isOnAPhone && isSheetOpen ? undefined : made;
  const ask = lesson && lesson.form !== "reminder" ? undefined : offer;
  const quest = useQuestDockOpen();
  const [preference, setExpanded] = useState<boolean>();
  const expanded = preference ?? (!lesson?.overview && !resume && shown?.moment !== "spire");
  const toggle = () => {
    closeQuestDock();
    if (!quest && expanded && lesson && !lesson.progress && !lesson.overview) lesson.close();
    else setExpanded(quest || !expanded);
  };
  const part: FramePart | null = lesson
    ? {
        tracker: { objective: lesson.overview ? words.opening.start : lesson.shownTitle, open: expanded, toggle },
        build: ({ look, width, height }) => emissaryScreen(lesson, look, width, height),
      }
    : resume
      ? {
          tracker: { objective: words.opening.resume, open: expanded, toggle },
          build: ({ look, width }) =>
            kitOf(look).panel({
              face: "bare",
              width,
              pad: [8, 8, 8, 8],
              body: [kitOf(look).button(words.opening.resume, resume, { kind: "primary" })],
            }),
        }
      : null;
  useFramePart("lesson", ask ? { build: ({ look, width }) => siteAlertOffer(ask, look, width) } : part);
  return null;
};

const usePicturesAhead = (aspect: AspectId | null): void =>
  useEffect(() => {
    if (aspect === null) return;
    for (const url of lessonPictures(aspect)) new Image().src = url;
  }, [aspect]);

const siteAlertOffer = (offer: SiteAlertOffer, look: HudLook, width: number): UiBox => {
  const kit = kitOf(look);
  const { line, accept, decline, problem, busy, onAccept, onDecline } = offer;
  const { type, tone, notice } = look;
  const asked = column(
    [
      text(line, notice.type, tone.ink, { shrink: true }),
      problem !== null && text(problem, type.label, tone.warn, { shrink: true }),
      row(
        [
          kit.button(accept, onAccept, { kind: "primary", disabled: busy }),
          kit.button(decline, onDecline, { kind: "quiet", size: "small", disabled: busy }),
        ],
        { gap: 8 },
      ),
    ],
    { gap: 6, grow: 1, shrink: true },
  );
  return kit.panel({
    face: "panel",
    width,
    pad: [10, 12, 10, 12],
    attributes: { "data-site-alert-offer": "" },
    body: [row([image(iconUrl("notifications"), 20), asked], { gap: 8 })],
  });
};

import type { AspectId } from "@bibliothecadao/types";
import { createElement, useEffect } from "react";

import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { useFramePart } from "@/hooks/use-frame-part";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useOpenFrames } from "@/ui/design-system/kit/open-frames";

import { emissaryScreen, lessonPictures } from "../tutorial/emissary-screen";
import { type LessonShown, useEmissaryLesson } from "../tutorial/use-emissary-lesson";
import type { SiteAlertOffer } from "./use-site-alert-offer";

interface OpeningNoticeProps {
  lesson: LessonShown | null;
  offer?: SiteAlertOffer;
}

export const OpeningNotice = (props: OpeningNoticeProps) =>
  createElement(LessonNotice, { ...props, key: props.lesson?.moment ?? null });

const LessonNotice = ({ lesson: shown, offer: made }: OpeningNoticeProps) => {
  const lesson = useEmissaryLesson(shown);
  usePicturesAhead(lesson?.aspect ?? null);
  const isOnAPhone = useHudLayout() === "phone";
  const isSheetOpen = useOpenFrames().length > 0;
  const offer = isOnAPhone && isSheetOpen ? undefined : made;
  const ask = lesson && lesson.form !== "reminder" ? undefined : offer;
  useFramePart(
    "lesson",
    ask
      ? { build: ({ look, width }) => siteAlertOffer(ask, look, width) }
      : lesson && { build: ({ look, width, height }) => emissaryScreen(lesson, look, width, height) },
  );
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
          kit.button(accept, onAccept, { size: "small", disabled: busy }),
          kit.button(decline, onDecline, { kind: "quiet", size: "small", disabled: busy }),
        ],
        { gap: 8 },
      ),
    ],
    { gap: 6, grow: 1, shrink: true },
  );
  return column([kit.notice({ face: "boxed", tint: "gold", iconUrl: iconUrl("notifications"), line: asked })], {
    width,
    element: { tag: "div", attributes: { "data-site-alert-offer": "" } },
  });
};

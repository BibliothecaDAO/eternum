import { useFramePart } from "@/hooks/use-frame-part";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";

import { emissaryScreen } from "../tutorial/emissary-screen";
import { type LessonShown, useEmissaryLesson } from "../tutorial/use-emissary-lesson";
import type { SiteAlertOffer } from "./use-site-alert-offer";

export const OpeningNotice = ({ lesson: shown, offer }: { lesson: LessonShown | null; offer?: SiteAlertOffer }) => {
  const lesson = useEmissaryLesson(shown);
  useFramePart(
    "lesson",
    lesson || offer
      ? {
          build: ({ look, width }) =>
            column([lesson && emissaryScreen(lesson, look, width), offer && siteAlertOffer(offer, look, width)], {
              gap: 6,
              align: "center",
            }),
        }
      : null,
  );
  return null;
};

const siteAlertOffer = (offer: SiteAlertOffer, look: HudLook, width: number): UiBox => {
  const kit = kitOf(look);
  const { line, accept, decline, problem, busy, onAccept, onDecline } = offer;
  return column(
    [
      kit.notice({
        tint: "gold",
        iconUrl: iconUrl("notifications"),
        line,
        action: busy ? undefined : kit.button(accept, onAccept, { size: "small" }),
      }),
      problem !== null && kit.notice({ tint: "warn", line: problem }),
      kit.button(decline, onDecline, { kind: "quiet", size: "small", disabled: busy }),
    ],
    { width, gap: 4, element: { tag: "div", attributes: { "data-site-alert-offer": "" } } },
  );
};

import { compactMarkUrl } from "../frame/silhouettes";
import { type MatchPage } from "@/three/game-ui/frame-places";
import { cubicBezier } from "framer-motion";

import { DAY_END_TIMING, type DayEndPhase } from "@/hooks/store/use-day-end-store";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, stack, image, text, type UiBox } from "@/three/ui/ui-node";
import { eventStage, revealAt } from "@/three/ui/parts/event-stage";
import type { FigureRoll } from "@/three/ui/figure-roll";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { isPicture, storyFace, toldLine } from "../../event-feed/feed-screen";
import type { ToldPart, ToldStory } from "../../event-feed/told-stories";
import { dayTotalCells, type DayTotals } from "../log/day-totals";
import type { DayGainsReading } from "../log/day-gains";
import { gainsOf } from "../log/today-screen";
import type { DayHistory } from "../log/player-day";

export interface DayBestLine {
  best: "castle" | "quest" | "armies";
  pictureUrl: string;
  parts: readonly ToldPart[];
}

export type DayLine = ToldStory | DayBestLine;

export interface DaySummaryView {
  endedDay: number;
  newDay: number | undefined;
  gains: DayGainsReading & Partial<DayTotals>;
  history: Exclude<DayHistory, "waiting">;
  lines: readonly DayLine[];
  onRetry: () => void;
  onShare?: () => void;
  onContinue: () => void;
}

export interface ShownSummary extends DaySummaryView {
  takesPress: boolean;
  roll?: FigureRoll;
}

export const blackAt = (phase: DayEndPhase, passedMs: number): number => {
  if (phase === "black") return 1;
  if (phase === "nightfall") return faded(passedMs, DAY_END_TIMING.nightfall);
  return phase === "dawn" ? 1 - faded(passedMs, DAY_END_TIMING.dawn) : 0;
};

const faded = (passedMs: number, seconds: number): number =>
  eased(Math.min(1, Math.max(0, passedMs / (seconds * 1_000))));
const eased = cubicBezier(0.4, 0, 0.2, 1);

const SKIP_EDGE = 16;

export const dayEndScreen = (
  phase: DayEndPhase,
  summary: ShownSummary | null,
  skip: () => void,
  look: HudLook,
  page: MatchPage,
): UiBox | null => {
  if (phase === "day") return null;
  const marks = { "data-day-end": phase };
  if (phase === "summary" && summary) {
    const over = daySummary(summary, look, page);
    return { ...over, element: { ...over.element!, attributes: marks } };
  }
  return stack([phase === "veil" && skipButton(skip, look, page)], {
    width: page.width,
    height: page.height,
    element: { tag: "div", layer: { modal: true }, attributes: marks },
  });
};

const skipButton = (skip: () => void, look: HudLook, { width, height, headInset, footInset }: MatchPage): UiBox => {
  const { phone } = look;
  return column([row([kitOf(look).button(words.skip, skip, {})], { justify: "end" })], {
    width,
    height,
    justify: phone ? "start" : "end",
    pad: [headInset + SKIP_EDGE, SKIP_EDGE, footInset + SKIP_EDGE, SKIP_EDGE],
  });
};

const daySummary = (view: ShownSummary, look: HudLook, page: MatchPage): UiBox => {
  const { endedDay, onShare, takesPress, roll, gains } = view;
  const activity = dayTotalCells({ reveals: undefined, cleared: undefined, ...gains }).filter(
    ({ total }) => total === "reveals" || total === "cleared",
  );
  const { button } = kitOf(look);
  return eventStage(
    page,
    look,
    {
      title: `${words.day} ${endedDay} ${words.dayDoneWord}`,
      closing: takesPress ? { label: words.close, close: view.onContinue } : undefined,
      body: (width) => [
        column(
          [
            column([gainsOf(view.gains, look)], { view: roll && (() => revealAt(roll, 0, width, 64)) }),
            unknownTotals(view, look),
            "reveals" in gains &&
              row(
                activity.map(({ icon, value, name }) =>
                  row(
                    [
                      image(compactMarkUrl(icon), 18),
                      text(value, look.type.strong, look.tone.gold),
                      text(name, look.type.label, look.tone.muted, { shrink: true }),
                    ],
                    { gap: 4, align: "center" },
                  ),
                ),
                { gap: 20, justify: "center", wrap: true, view: roll && (() => revealAt(roll, 1, width, 32)) },
              ),
            view.lines.length > 0 && kitOf(look).rule(),
            column([dayLines(view.lines, look)], { view: roll && (() => revealAt(roll, 2, width, 100)) }),
          ],
          { gap: 16, pad: [16, 0, 12, 0] },
        ),
      ],
      actions: [
        onShare && button(words.dayShare.share, onShare, { iconUrl: compactMarkUrl("share"), disabled: !takesPress }),
        continueButton(view, look),
      ],
    },
    { back: takesPress ? view.onContinue : () => {} },
  );
};

const continueButton = ({ newDay, takesPress, onContinue }: ShownSummary, look: HudLook): UiBox => {
  const word = newDay === undefined ? words.continue : words.dayDone.beginDay(newDay);
  const go = kitOf(look).button(word, onContinue, {
    kind: "primary",
    iconUrl: compactMarkUrl("play"),
    disabled: !takesPress,
  });
  if (!takesPress) return go;
  return { ...go, element: { ...go.element!, attributes: { ...go.element!.attributes, "data-day-continue": "" } } };
};

const unknownTotals = ({ history, onRetry }: DaySummaryView, look: HudLook): UiBox | false => {
  if (history === "whole") return false;
  const failed = history === "failed";
  return kitOf(look).notice({
    tint: failed ? "bad" : "muted",
    line: words.dayTotalsUnknown,
    urgent: failed,
    action: failed ? kitOf(look).button(words.tryAgain, onRetry, { size: "small" }) : undefined,
  });
};

const bestFace = (line: DayBestLine, look: HudLook) => ({
  key: line.best,
  pictureUrl: line.pictureUrl,
  title: toldLine(line, look),
  attributes: { "data-day-best": line.best },
});

const plainFace = (told: ToldStory, look: HudLook) => {
  const sign = told.parts.find(isPicture);
  if (!sign) return storyFace(told, look);
  const parts = told.parts.filter((part) => part !== sign);
  return { ...storyFace({ ...told, parts }, look), pictureUrl: iconUrl(sign.picture) };
};

const dayLines = (lines: readonly DayLine[], look: HudLook): UiBox | false =>
  lines.length > 0 &&
  column(
    lines.map((line) =>
      kitOf(look).listRow({
        ...("best" in line ? bestFace(line, look) : plainFace(line, look)),
        bare: true,
        wraps: true,
      }),
    ),
    { gap: 4, element: { tag: "div", attributes: { "data-day-lines": "" } } },
  );

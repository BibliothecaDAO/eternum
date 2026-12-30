import { useEffect, useRef, useState } from "react";
import { aspectName, sharedWords } from "@bibliothecadao/types";

import { useKeyboardHeight } from "@/hooks/use-keyboard-inset";
import { useOpenFrames } from "@/ui/design-system/kit/open-frames";
import { type LessonLine, type LessonLines, words, type OpeningRules } from "@/ui/design-system/kit/words";

import { useIsOrderOpen } from "../hud/army-order";
import { OPENING, type OpeningMoment, firstWinStep, screenOf, teacherAspectOf } from "../opening/opening";
import type { TutorialDisplayStatus } from "../opening/opening-state";
import type { EmissaryForm, EmissaryLesson } from "./emissary-screen";
import { lineOn, saidWith } from "./lesson-line";

const CONFIRM_MS = 3_000;

export interface LessonShown {
  moment: OpeningMoment;
  rules: OpeningRules;
  status: TutorialDisplayStatus;
  phone: boolean;
  onMap: boolean;
  dismiss: () => void;
  show?: () => void;
  goRealm?: () => void;
  goSurface?: () => void;
  pickArmy?: (army: number) => void;
  start?: () => void;
  skipAll?: () => void;
}

export const useEmissaryLesson = (shown: LessonShown | null): EmissaryLesson | null => {
  const [skipAskedOn, setSkipAskedOn] = useState<OpeningMoment | null>(null);
  const openFrames = useOpenFrames();
  const framesOpen = openFrames.map((frame) => frame.opening).join();
  const isOrderOpen = useIsOrderOpen();
  const mapNeedsRoom = shown?.phone === true && isOrderOpen;
  const [expandedAt, setExpandedAt] = useState<string | null>(null);

  useRetireConfirmed(shown);
  if (!shown) return null;
  const { moment, rules, status, phone, onMap, dismiss, skipAll } = shown;
  const screen = phone ? "phone" : "desktop";
  const say = (line: LessonLine | LessonLines) => saidWith(lineOn(line, screen), rules.day);
  const foldedAt = `${moment}:${framesOpen}:${mapNeedsRoom}`;
  const aspect = teacherAspectOf(moment, rules.ownAspect);
  if (aspect === null) return null;
  const spec = OPENING[moment];
  const asks = "asks" in spec ? spec.asks : undefined;
  const confirmation = status === "completed" ? confirmationOf(moment, rules, say) : undefined;
  const completed = confirmation !== undefined;
  const asked = !completed && skipAll !== undefined && skipAskedOn === moment;
  const title = words.opening.titles[moment](rules);
  const form = lessonForm({
    openFrames: openFrames.map((frame) => frame.label),
    asks: asks?.sheet,
    confirming: status === "completed",
    expanded: expandedAt === foldedAt,
  });
  const acts = !("actsWhen" in spec) || spec.actsWhen(rules);
  const way = acts ? wayTo(moment, onMap) : undefined;
  const wayThere = way && say(way);
  const sight = completed || asked || wayThere !== undefined ? undefined : sightOf(moment, rules);
  const folded = completed ? undefined : foldedOf(moment);
  const step = acts ? actionOf(moment, rules) : undefined;
  const progress = firstWinStep(moment);
  const givesRoom = openFrames.length > 0 || mapNeedsRoom;
  const overview =
    shown.start && moment === "barracks" && !onMap && !givesRoom && form === "reminder"
      ? { finishHeight: rules.finishHeight, start: shown.start }
      : undefined;
  const shortcut = acts && !givesRoom && !asked && form === "reminder" ? lessonShortcut(shown) : undefined;
  const action = wayThere ?? (step && say(step));
  const reason = words.opening.lines[moment](rules);
  const saysTheNextPress = wayThere !== undefined && reason === sightOf(moment, rules);
  const taught = form === "strip" ? asks?.line(rules) : saysTheNextPress ? undefined : reason;
  return {
    form,
    progress,
    overview,
    shortcut,
    aspect,
    speaker: sharedWords.aspectOf(aspectName(aspect)),
    title,
    shownTitle: confirmation?.title ?? title,
    line: confirmation?.line ?? (asked ? words.opening.skipFinal : taught),
    sight,
    folded: folded ?? (sight === undefined ? undefined : [sight]),
    picture: "picture" in spec ? spec.picture : undefined,
    action: completed || asked ? undefined : action,
    completed,
    givesRoom,
    saidOnCard: openFrames.some(({ says }) => says !== undefined && says === sight),
    skipping:
      skipAll && !completed
        ? { asked, ask: () => setSkipAskedOn(moment), keep: () => setSkipAskedOn(null), skip: skipAll }
        : null,
    attributes: {
      "data-tutorial-dock": moment,
      "data-tutorial-aspect": String(aspect),
      "data-tutorial-status": status,
      "data-tutorial-form": form,
    },
    unfold: () => {
      setExpandedAt(form === "card" ? null : foldedAt);
    },
    close: dismiss,
  };
};

const lessonShortcut = ({ moment, rules, onMap, goRealm, goSurface, pickArmy, show }: LessonShown) => {
  const screen = screenOf(moment);
  if (!onMap && screen === "map" && goSurface) return { label: words.opening.doors.surface(), press: goSurface };
  if (onMap && screen === "realm" && goRealm) return { label: words.opening.doors.realm(), press: goRealm };
  if (!onMap) return undefined;
  const explorer = rules.explorer;
  if (moment === "explore" && explorer && !explorer.picked && pickArmy) {
    return { label: words.opening.pickArmy, press: () => pickArmy(explorer.army) };
  }
  if (moment === "attack" && show) return { label: words.opening.show, spoken: words.opening.showEnemy, press: show };
  return undefined;
};

const foldedOf = (moment: OpeningMoment): readonly string[] | undefined =>
  moment in words.opening.folded ? words.opening.folded[moment as keyof typeof words.opening.folded] : undefined;

const actionOf = (moment: OpeningMoment, rules: OpeningRules): LessonLine | LessonLines | undefined => {
  if (moment === "explore" && rules.explorer?.picked) return words.opening.explorePicked;
  return moment in words.opening.actions
    ? words.opening.actions[moment as keyof typeof words.opening.actions]
    : undefined;
};

const wayTo = (moment: OpeningMoment, onMap: boolean): LessonLine | undefined => {
  const screen = screenOf(moment);
  return screen === undefined || screen === (onMap ? "map" : "realm") ? undefined : words.opening.goTo[screen];
};

const sightOf = (moment: OpeningMoment, rules: OpeningRules): string | undefined =>
  moment in words.opening.sights
    ? words.opening.sights[moment as keyof typeof words.opening.sights](rules) || undefined
    : undefined;

const confirmationOf = (
  moment: OpeningMoment,
  rules: OpeningRules,
  say: (line: LessonLine | LessonLines) => string,
) => {
  if (!(moment in words.opening.completed)) return undefined;
  const { title, line } = words.opening.completed[moment as keyof typeof words.opening.completed];
  return { title, line: say(typeof line === "function" ? line(rules) : line) };
};

const lessonForm = (lesson: {
  openFrames: readonly string[];
  asks: string | undefined;
  confirming: boolean;
  expanded: boolean;
}): EmissaryForm => {
  if (lesson.confirming) return "strip";
  if (lesson.expanded) return "card";
  return lesson.asks !== undefined && lesson.openFrames.includes(lesson.asks) ? "strip" : "reminder";
};

const useRetireConfirmed = (shown: LessonShown | null): void => {
  const confirmed = shown?.status === "completed" ? shown.moment : null;
  const latestDismiss = useRef(shown?.dismiss);
  latestDismiss.current = shown?.dismiss;
  const hiddenByKeyboard = useKeyboardHeight() > 0;
  useEffect(() => {
    if (confirmed === null || hiddenByKeyboard) return;
    const timer = setTimeout(() => latestDismiss.current?.(), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirmed, hiddenByKeyboard]);
};

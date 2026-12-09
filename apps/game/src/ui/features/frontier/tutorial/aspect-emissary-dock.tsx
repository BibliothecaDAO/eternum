import "./aspect-emissary-dock.css";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { Icon } from "@/ui/design-system/icon";
import { useOpenFrames } from "@/ui/design-system/kit/open-frames";
import {
  HudQuestControl,
  HudQuestLine,
  HudQuestOk,
  HudQuestPanel,
  HudQuestDone,
} from "@/ui/design-system/kit/quest-panel";
import { words, type OpeningRules } from "@/ui/design-system/kit/words";
import { OPENING, teacherAspectOf, type OpeningMoment } from "../opening/opening";
import type { TutorialDisplayStatus } from "../opening/opening-state";
import { resolveAspectEmissary } from "./aspect-emissaries";

const CONFIRM_MS = 6_000;

type DockForm = "card" | "strip" | "reminder";

export interface AspectEmissaryDockProps {
  readonly moment: OpeningMoment;
  readonly rules: OpeningRules;
  readonly layout?: "desktop" | "phone";
  readonly status?: TutorialDisplayStatus;
  readonly onDismiss: () => void;
  readonly onSkipAll?: () => void;
}

export function AspectEmissaryDock({
  moment,
  rules,
  layout = "desktop",
  status = "showing",
  onDismiss,
  onSkipAll,
}: AspectEmissaryDockProps) {
  const spec = OPENING[moment];
  const aspectId = teacherAspectOf(moment, rules.ownAspect);
  const dock = useRetireOnceSeen(status === "completed" ? moment : null, onDismiss);
  const [skipAskedOn, setSkipAskedOn] = useState<OpeningMoment | null>(null);
  const openFrames = useOpenFrames();
  const framesOpen = openFrames.map((frame) => frame.opening).join();
  const [expandedOver, setExpandedOver] = useState<string | null>(null);
  if (aspectId === null) return null;
  const emissary = resolveAspectEmissary(aspectId);
  const phone = layout === "phone";
  const confirmation =
    moment in words.opening.completed
      ? words.opening.completed[moment as keyof typeof words.opening.completed]
      : undefined;
  const completed = status === "completed" && confirmation !== undefined;
  const askingSkip = !completed && onSkipAll !== undefined && skipAskedOn === moment;
  const says = (lessonLine: string | undefined) =>
    completed ? confirmation.line : askingSkip ? words.opening.skipFinal : lessonLine;
  const title = words.opening.titles[moment](rules);
  const shownTitle = completed ? confirmation.title : title;
  const form = dockForm({
    phone,
    openFrames: openFrames.map((frame) => frame.label),
    asks: "asks" in spec ? spec.asks.sheet : undefined,
    confirming: status === "completed",
    expanded: expandedOver === framesOpen,
  });
  const skipControls = (Control: SkipControl) =>
    onSkipAll &&
    !completed && (
      <SkipControls
        Control={Control}
        asking={askingSkip}
        onAsk={() => setSkipAskedOn(moment)}
        onKeep={() => setSkipAskedOn(null)}
        onSkip={onSkipAll}
      />
    );
  const done = completed && <HudQuestDone label={words.opening.completedLabel} />;
  const portrait = (size: number) => (
    <Icon name={emissary.portrait} size={size} alt={emissary.name} className="emissary-dock__portrait" />
  );

  const lessonLine = says(words.opening.lines[moment](rules));
  const action = !completed && !askingSkip && (
    <span className="emissary-dock__action">
      <Icon name={spec.icon} size={15} />
      <span>{words.opening.actions[moment]}</span>
    </span>
  );
  const lessonDock = {
    "data-tutorial-dock": moment,
    "data-tutorial-aspect": aspectId,
    "data-tutorial-layout": layout,
    "data-tutorial-status": status,
    "data-tutorial-form": form,
  };

  if (form === "card")
    return (
      <HudQuestPanel
        panelRef={dock}
        layout={layout}
        tone={completed ? "done" : "aspect"}
        aspect={aspectId}
        picture={{ icon: emissary.portrait, alt: emissary.name }}
        badge={{ aspect: aspectId }}
        kicker={emissary.name}
        title={shownTitle}
        label={title}
        controls={
          <>
            {skipControls(HudQuestControl)}
            {!askingSkip && <HudQuestOk onClose={onDismiss} />}
          </>
        }
        attributes={lessonDock}
      >
        <HudQuestLine end={completed && <HudQuestDone label={words.opening.completedLabel} />}>
          <span>{lessonLine}</span>
          {action}
        </HudQuestLine>
      </HudQuestPanel>
    );

  return (
    <aside
      ref={dock}
      {...lessonDock}
      aria-label={`${emissary.name}: ${title}`}
      className={`emissary-dock emissary-dock--${form} pointer-events-auto${phone ? " emissary-dock--phone" : ""}${completed ? " emissary-dock--completed" : ""}`}
      style={emissary.style}
    >
      {form === "reminder" ? (
        <>
          <span className="emissary-dock__fold-portrait">{portrait(22)}</span>
          <span className="emissary-dock__fold-label">{words.opening.tutorial}</span>
          <span className="emissary-dock__fold-title">{shownTitle}</span>
          <button
            type="button"
            className="emissary-dock__btn emissary-dock__fold-btn"
            aria-label={words.opening.showLesson}
            onClick={() => setExpandedOver(framesOpen)}
          >
            ▾
          </button>
          <EmissaryOk onClose={onDismiss} />
        </>
      ) : (
        <>
          <span className="emissary-dock__fold-portrait">{portrait(32)}</span>
          <span className="emissary-dock__strip-text">
            <span className="emissary-dock__strip-title">{shownTitle}</span>
            <span className="emissary-dock__strip-line">
              {says("asks" in spec ? spec.asks.line(rules) : undefined)}
            </span>
          </span>
          <span className="emissary-dock__controls">
            {done}
            {skipControls(StripButton)}
            {completed && <EmissaryOk onClose={onDismiss} />}
          </span>
        </>
      )}
    </aside>
  );
}

const EmissaryOk = ({ onClose }: { onClose: () => void }) => (
  <button type="button" className="emissary-dock__btn emissary-dock__ok" onClick={onClose}>
    {words.ok}
  </button>
);

const dockForm = (dock: {
  phone: boolean;
  openFrames: readonly string[];
  asks: string | undefined;
  confirming: boolean;
  expanded: boolean;
}): DockForm => {
  if (!dock.phone || dock.openFrames.length === 0) return "card";
  if (dock.confirming || (dock.asks !== undefined && dock.openFrames.includes(dock.asks))) return "strip";
  return dock.expanded ? "card" : "reminder";
};

type SkipControl = (props: { onClick: () => void; children: ReactNode }) => ReactNode;

const StripButton: SkipControl = ({ onClick, children }) => (
  <button type="button" className="emissary-dock__btn" onClick={onClick}>
    {children}
  </button>
);

const SkipControls = ({
  Control,
  asking,
  onAsk,
  onKeep,
  onSkip,
}: {
  Control: SkipControl;
  asking: boolean;
  onAsk: () => void;
  onKeep: () => void;
  onSkip: () => void;
}) => (
  <>
    <Control onClick={asking ? onSkip : onAsk}>{words.opening.skipTutorial}</Control>
    {asking && <Control onClick={onKeep}>{words.opening.keepTutorial}</Control>}
  </>
);

function useRetireOnceSeen(confirmed: OpeningMoment | null, retire: () => void) {
  const [element, dock] = useState<HTMLElement | null>(null);
  const latestRetire = useRef(retire);
  latestRetire.current = retire;
  useEffect(() => {
    if (confirmed === null || !element) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScreen = (visible: boolean) => {
      clearTimeout(timer);
      timer = visible ? setTimeout(() => latestRetire.current(), CONFIRM_MS) : undefined;
    };
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => onScreen(entries.some((entry) => entry.isIntersecting)));
    if (observer) observer.observe(element);
    else onScreen(true);
    return () => {
      clearTimeout(timer);
      observer?.disconnect();
    };
  }, [confirmed, element]);
  return dock;
}

import { type ReactNode, useContext } from "react";

import { TriumphBanner } from "@/ui/features/frontier/aspect/triumph-announcements";
import { QUEST_DOCK_CASES } from "@/ui/features/frontier/day/quest-dock-fixtures";
import { QuestDockView } from "@/ui/features/frontier/day/quest-dock-view";
import { OPENING_RULES } from "@/ui/features/frontier/opening/opening-fixtures";
import { AspectEmissaryDock } from "@/ui/features/frontier/tutorial/aspect-emissary-dock";
import { words } from "@/ui/design-system/kit/words";

import { DeviceContext, Element } from "./sheet-element";

const noop = () => {};

const LESSONS = [
  ["Lesson running", "barracks", "showing"],
  ["Lesson done", "barracks", "completed"],
  ["Last lesson done", "explore", "completed"],
] as const;

const TRIUMPH = {
  aspectId: 2,
  stage: 2,
  name: words.aspectPage.triumph[2],
  rule: words.dayBanner.triumphRule[2](150),
  dayIndex: 4,
  timeLeft: "5h",
} as const;

export const QuestPanelSection = () => {
  const layout = useContext(DeviceContext) === "phone" ? "phone" : "desktop";
  return (
    <Element
      name="Quest panel"
      rule="One panel for the day's quest, a bane, a lesson and a Triumph: the state colours the whole card (a bane red, orange, green, then yellow) and the picture fills its left side; a quest reads its objective with its count beside it, a thin bar under them, then its rewards with Claim at the row's end, where a check mark replaces it once claimed, so one quest keeps its height in every state; rewards read in full (8,000) unless the row does not fit, then short (8K)."
      sheet={
        <div className="flex flex-col gap-4">
          {Object.entries(QUEST_DOCK_CASES).map(([state, props]) => (
            <State key={state} label={state}>
              <QuestDockView {...props} layout={layout} />
            </State>
          ))}
          {LESSONS.map(([state, moment, status]) => (
            <State key={state} label={state}>
              <AspectEmissaryDock
                moment={moment}
                rules={OPENING_RULES}
                layout={layout}
                status={status}
                onDismiss={noop}
                onSkipAll={noop}
              />
            </State>
          ))}
          <State label="Triumph active">
            <TriumphBanner phase="active" entry={TRIUMPH} layout={layout} onClose={noop} />
          </State>
          <State label="Triumph reached">
            <TriumphBanner phase="scheduled" entry={TRIUMPH} layout={layout} onClose={noop} />
          </State>
        </div>
      }
    />
  );
};

const State = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-1" data-sheet-state={label}>
    <span data-lab-chrome className="text-xs text-white/60">
      {label}
    </span>
    {children}
  </div>
);

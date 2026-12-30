import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { type ClockPhrase, words } from "@/ui/design-system/kit/words";
import type { QuestFragmentDrip } from "@bibliothecadao/eternum";
import { formatAmount, formatGain } from "@bibliothecadao/types";

import { type DayClock, dayElapsedShare } from "../hud/day-clock";
import type { DayGainsReading } from "./day-gains";
import type { BoonToday } from "../day/boon-face";

import { questDockScreen, type QuestCard } from "../day/quest-dock-screen";
import type { WeekDay } from "./quest-week";

export interface TodayView {
  day: number | undefined;
  lastDay?: number;
  clock: DayClock;
  quest: QuestCard | null;
  boons: readonly BoonToday[];
  week?: readonly WeekDay[];
  questFragments?: QuestFragmentDrip;
  gains: DayGainsReading;
  openRecap?: () => void;
  close: () => void;
}

const CLOCK_TINTS = { calm: undefined, amber: "warn", ember: "bad" } as const satisfies Record<
  DayClock["tone"],
  "warn" | "bad" | undefined
>;

export const todaySheet = (view: TodayView, { look, width, height }: FrameSpace): UiBox =>
  kitOf(look).frame({
    title: titleOf(view),
    label: words.todayWord,
    banner: { eyebrow: words.todayWord, artUrl: iconUrl("calendar", 128), painting: "season-citadel" },
    closing: { label: words.close, close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "", "data-today": "" },
    body: [
      column(
        [
          timeLeft(view.clock, look),
          dayBar(view.clock, look),
          look.phone && view.quest && questDockScreen(view.quest, look, width - 2 * look.skin.window.inside),
          look.phone && boonsOf(view.boons, look),
          questsOf(view, look),
          kitOf(look).rule(),
          gainsOf(view.gains, look),
        ],
        { gap: look.phone ? 8 : 12 },
      ),
    ],
    actions: view.openRecap && [
      kitOf(look).button(words.today.yesterdaysRecap, view.openRecap, { iconUrl: iconUrl("arrow-right") }),
    ],
  });

const boonsOf = (boons: readonly BoonToday[], look: HudLook): UiNode | null => {
  if (!boons.length) return null;
  const { type, tone } = look;
  const kit = kitOf(look);
  return column(
    boons.map((boon) =>
      row(
        [
          kit.mark({
            iconUrl: boon.iconUrl,
            label: boon.line,
            size: 36,
            tint: boon.effect === "boon" ? tone.good : tone.bane,
          }),
          text(boon.onItsDay, type.label, boon.effect === "boon" ? tone.good : tone.bane, { grow: 1 }),
        ],
        { key: boon.kind, gap: 8, align: "center" },
      ),
    ),
    { gap: 6 },
  );
};

const titleOf = ({ day, lastDay }: TodayView): string =>
  day !== undefined && lastDay !== undefined
    ? words.dayOfSeason(formatAmount(day), formatAmount(lastDay))
    : `${words.day} ${formatAmount(day)}`;

const timeLeft = ({ secondsLeft, tone }: DayClock, look: HudLook): UiBox => {
  const left = words.dayLeft(secondsLeft);
  return kitOf(look).chip(left.reading, {
    iconUrl: iconUrl("hourglass"),
    tint: CLOCK_TINTS[tone],
    tip: words.phraseText(left),
    attributes: { "data-tone": tone },
  });
};

const dayBar = (clock: DayClock, look: HudLook): UiBox =>
  column(
    [
      row([phrase(words.today.ends(clock.endsAt), look), phrase(words.tomorrowLasts(clock.tomorrowSeconds), look)], {
        gap: 8,
        justify: "between",
        element: { tag: "p", attributes: { role: "timer" } },
      }),
      kitOf(look).bar({
        label: words.phraseText(words.dayLeft(clock.secondsLeft)),
        value: dayElapsedShare(clock) ?? null,
        max: 1,
        tint: CLOCK_TINTS[clock.tone],
      }),
    ],
    { gap: 6 },
  );

const phrase = (said: string | ClockPhrase, { type, tone }: HudLook): UiNode =>
  typeof said === "string"
    ? text(said, type.label, tone.muted)
    : row([text(said.words, type.label, tone.muted), text(said.reading, type.labelStrong, tone.ink)], { gap: 4 });

const questsOf = ({ week, questFragments }: TodayView, look: HudLook): UiNode | null => {
  const pay = questFragments && questFragments.max > 0 && fragmentsPaid(questFragments, look);
  if (!week && !pay) return null;
  const title = week ? words.opening.week : words.dayBanner.quest;
  return column(
    [
      row([text(title, look.type.caps, look.tone.muted, { grow: 1 }), pay], { gap: 8, align: "center" }),
      week &&
        row(
          week.map((day) => questDay(day, look)),
          { justify: "between", pad: [0, 4, 4, 4] },
        ),
    ],
    { gap: 8, element: { tag: "section", label: title } },
  );
};

const fragmentsPaid = (fragments: QuestFragmentDrip, look: HudLook): UiBox =>
  kitOf(look).chip(words.dayBanner.questFragmentDrip(fragments), {
    iconUrl: iconUrl("fragment"),
    tint: "gold",
  });

const questDay = ({ day, quest, when, standing }: WeekDay, look: HudLook): UiBox => {
  const name = words.opening.weekDay(day, quest.name);
  const isToday = when === "today";
  const done = standing !== "running";
  const waits = standing === "completed";
  const missed = when === "past" && !done;
  return kitOf(look).mark({
    iconUrl: quest.iconUrl,
    label: name,
    tip: name,
    size: isToday ? 40 : 32,
    state: done || isToday ? "lit" : "faint",
    named: isToday ? { word: words.todayWord, width: 40 } : undefined,
    badge:
      done && !waits
        ? { iconUrl: iconUrl("check"), tint: "good", face: "filled" }
        : missed
          ? { iconUrl: iconUrl("close"), tint: "muted", face: "outlined" }
          : { word: String(day), tint: isToday ? "ink" : "muted", face: "outlined" },
  });
};

export const gainsOf = ({ essence, labor, glory }: DayGainsReading, look: HudLook): UiBox =>
  row(
    [
      essence !== 0 && gain("essence", "essence", formatGain(essence), words.essence, look),
      labor !== 0 && gain("labor", "labor", formatGain(labor), words.labor, look),
      gain("glory", "crown", formatAmount(glory), words.aspectPage.glory, look),
    ],
    { gap: 8 },
  );

const gain = (total: string, icon: IconMeaning, value: string, name: string, look: HudLook): UiBox =>
  kitOf(look).figure({
    value,
    caption: name,
    iconUrl: iconUrl(icon),
    size: "small",
    grow: 1,
    label: `${name} ${value}`,
    attributes: { "data-total": total },
  });

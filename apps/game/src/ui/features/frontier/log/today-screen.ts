import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { type ClockPhrase, words } from "@/ui/design-system/kit/words";
import type { QuestFragmentDrip } from "@bibliothecadao/eternum";
import { formatAmount, formatShort } from "@bibliothecadao/types";

import { standingColor } from "../day/quest-standing";
import { type DayClock, dayElapsedShare } from "../hud/day-clock";
import type { DayGainsReading } from "./day-gains";
import type { BoonToday } from "../day/boon-face";
import { questPill, type QuestView } from "../frame/top-bar";
import type { WeekDay } from "./quest-week";

export interface TodayView {
  day: number | undefined;
  lastDay?: number;
  clock: DayClock;
  quest: QuestView | null;
  boons: readonly BoonToday[];
  week?: readonly WeekDay[];
  questFragments?: QuestFragmentDrip;
  gains: DayGainsReading;
  openRecap?: () => void;
  close: () => void;
}

const BOON_PICTURE = 28;
const CLOCK_TINTS = { calm: undefined, amber: "warn", ember: "bad" } as const satisfies Record<
  DayClock["tone"],
  "warn" | "bad" | undefined
>;

export const todaySheet = (view: TodayView, { look, width, height }: FrameSpace): UiBox =>
  kitOf(look).frame({
    title: titleOf(view),
    label: words.todayWord,
    cue: [timeLeft(view.clock, look)],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "", "data-today": "" },
    body: [
      column(
        [
          dayBar(view.clock, look),
          look.phone && view.quest && questToday(view.quest, look),
          look.phone && boonsOf(view.boons, look),
          questsOf(view, look),
          kitOf(look).rule(),
          gainsOf(view.gains, look),
        ],
        { gap: 12 },
      ),
    ],
    actions: view.openRecap && [
      kitOf(look).button(words.today.yesterdaysRecap, view.openRecap, { iconUrl: iconUrl("arrow-right") }),
    ],
  });

const questToday = (quest: QuestView, look: HudLook): UiBox =>
  column(
    [
      questPill(look, quest, "name"),
      quest.objective && text(quest.objective, look.type.label, look.tone.muted, { shrink: true }),
    ],
    { gap: 4 },
  );

const boonsOf = (boons: readonly BoonToday[], { type, tone }: HudLook): UiNode | null =>
  boons.length === 0
    ? null
    : column(
        boons.map(({ kind, icon, line, effect }) =>
          row(
            [
              image(iconUrl(icon), BOON_PICTURE),
              text(line, type.label, effect === "boon" ? tone.good : tone.bane, { grow: 1 }),
            ],
            { key: kind, gap: 8, align: "center" },
          ),
        ),
        { gap: 6 },
      );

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
  const idle = standing === "running" && when !== "today";
  return kitOf(look).mark({
    iconUrl: iconUrl(quest.icon),
    label: name,
    tip: name,
    size: 32,
    tint: standing === "running" ? undefined : standingColor(look, standing),
    rim: when === "today" ? "ink" : undefined,
    state: idle ? "faint" : "lit",
    badge: { word: String(day), tint: when === "today" ? "ink" : "muted", face: "outlined" },
  });
};

export const gainsOf = ({ essence, labor, glory }: DayGainsReading, look: HudLook): UiBox =>
  row(
    [
      gain("essence", "essence", formatShort(essence, { signed: true }), words.essence, look),
      gain("labor", "labor", formatShort(labor, { signed: true }), words.labor, look),
      gain("glory", "crown", formatShort(glory), words.aspectPage.glory, look),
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

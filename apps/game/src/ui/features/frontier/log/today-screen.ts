import { compactMarkUrl } from "../frame/silhouettes";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
import { type ClockPhrase, words } from "@/ui/design-system/kit/words";
import type { QuestFragmentDrip } from "@bibliothecadao/eternum";
import { formatAmount, formatGain, RealmLevels } from "@bibliothecadao/types";

import { type DayClock, dayElapsedShare } from "../hud/day-clock";
import type { DayGainsReading } from "./day-gains";
import type { BoonToday } from "../day/boon-face";

import { questDockScreen, type QuestCard } from "../day/quest-dock-screen";
import type { WeekDay } from "./quest-week";

const chapters = [
  { key: RealmLevels.Settlement, entries: ["economy", "orders", "fight", "reset", "city"] },
  { key: RealmLevels.City, entries: ["range", "scouts", "upgrade", "oath", "training", "kingdom"] },
  { key: RealmLevels.Kingdom, entries: ["lore", "well", "supply", "relic"] },
] as const satisfies readonly { key: RealmLevels; entries: readonly (keyof typeof words.opening.path)[] }[];

export type GuideChapter = (typeof chapters)[number]["key"];

interface GameGuide {
  chapter: GuideChapter | null;
  show: (chapter: GuideChapter | null) => void;
  toggle?: { label: string; press: () => void };
  level: number;
}

export interface TodayView {
  guide?: GameGuide;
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
    title: words.todayWord,
    heading: titleOf(view),
    status: timeLeft(view.clock, look),
    closing: { label: words.close, close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "", "data-today": "" },
    body: [
      column(
        [
          view.guide?.chapter != null && dayHeading(view, look),
          view.guide && view.guide.chapter !== null
            ? gameGuide(view.guide, look)
            : column(
                [
                  dayBar(view.clock, look),
                  questsOf(view, look),
                  view.quest && questDockScreen(view.quest, look, width - 2 * look.skin.window.inside),
                  boonsOf(view.boons, look),
                  kitOf(look).rule(),
                  gainsOf(view.gains, look),
                ],
                { gap: look.phone ? 8 : 12 },
              ),
        ],
        { gap: look.phone ? 8 : 12 },
      ),
    ],
    actions: [
      view.guide?.chapter === null && dayHeading(view, look),
      view.openRecap &&
        kitOf(look).button(words.today.yesterdaysRecap, view.openRecap, { iconUrl: compactMarkUrl("arrow-right") }),
    ],
  });

const dayHeading = ({ guide }: TodayView, look: HudLook): UiBox | null => {
  if (!guide) return null;
  const reading = guide.chapter !== null;
  const toggle = () => guide.show(reading ? null : currentChapter(guide.level));
  const label = reading ? words.todayWord : words.opening.overviewLabel;
  return row([kitOf(look).button(label, toggle, { kind: "quiet", size: "small" })], {
    align: "center",
    justify: "between",
  });
};

const currentChapter = (level: number): GuideChapter =>
  chapters.find(({ key }) => key >= level)?.key ?? RealmLevels.Kingdom;

const gameGuide = ({ chapter, show, toggle }: GameGuide, look: HudLook): UiBox => {
  const kit = kitOf(look);
  const choices = chapters.map(({ key }) => ({ key, label: words.realmLevel.names[key] }));
  const rows = chapters.find(({ key }) => key === chapter)!.entries;
  return column(
    [
      row([
        kit.tabs({ label: words.opening.overviewLabel, phone: look.phone, choices, chosen: chapter, choose: show }),
      ]),
      toggle && kit.button(toggle.label, toggle.press, { size: "small" }),
      ...rows.map((key) => {
        const { title, line } = words.opening.path[key];
        return column([text(title, look.type.labelStrong, look.tone.gold), text(line, look.type.body, look.tone.ink)], {
          key,
          gap: 2,
        });
      }),
    ],
    { gap: 12, element: { tag: "section", label: words.opening.overviewLabel } },
  );
};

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
    iconUrl: compactMarkUrl("hourglass"),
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
    iconUrl: compactMarkUrl("fragment"),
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
        ? { iconUrl: compactMarkUrl("check"), tint: "good", face: "filled" }
        : missed
          ? { iconUrl: compactMarkUrl("close"), tint: "muted", face: "outlined" }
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
    iconUrl: compactMarkUrl(icon),
    size: "small",
    grow: 1,
    label: `${name} ${value}`,
    attributes: { "data-total": total },
  });

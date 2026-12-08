import "./today-sheet.css";

import { formatAmount } from "@bibliothecadao/types";
import type { QuestFragmentDrip } from "@bibliothecadao/eternum";
import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudChip, HudMeter, HudSheet } from "@/ui/design-system/kit/hud-elements";
import {
  DAY,
  DAY_BANNER_WORDS,
  dayLeft,
  dayOfSeason,
  OPENING_WORDS,
  phraseText,
  TODAY,
  TODAY_WORDS,
  tomorrowLasts,
} from "@/ui/design-system/kit/words";

import { dayElapsedShare, type DayClock } from "../hud/day-clock";
import { STORE_TONES } from "../hud/status-strip";
import { DayGains, type DayGainsReading } from "./day-gains";
import { standingStyle } from "../day/quest-standing";
import type { WeekDay } from "./quest-week";

export const TodaySheet = ({
  day,
  lastDay,
  clock,
  week,
  questFragments,
  gains,
  onRecap,
  onClose,
}: {
  day: number | undefined;
  lastDay?: number;
  clock: DayClock;
  week?: readonly WeekDay[];
  questFragments?: QuestFragmentDrip;
  gains: DayGainsReading;
  onRecap?: () => void;
  onClose: () => void;
}) => (
  <HudSheet
    label={TODAY}
    title={
      day !== undefined && lastDay !== undefined
        ? dayOfSeason(formatAmount(day), formatAmount(lastDay))
        : `${DAY} ${formatAmount(day)}`
    }
    beside={
      <HudChip tone={STORE_TONES[clock.tone].meter} icons={["hourglass"]} tip={phraseText(dayLeft(clock.secondsLeft))}>
        {dayLeft(clock.secondsLeft).reading}
      </HudChip>
    }
    onClose={onClose}
  >
    <div data-today className="today-sheet">
      <div className="today-sheet__day">
        <p role="timer" className="today-sheet__clock">
          <span>{TODAY_WORDS.ends(clock.endsAt)}</span>
          <span>
            {tomorrowLasts(clock.tomorrowSeconds).words} <b>{tomorrowLasts(clock.tomorrowSeconds).reading}</b>
          </span>
        </p>
        <HudMeter
          share={dayElapsedShare(clock) ?? 0}
          tone={STORE_TONES[clock.tone].meter}
          label={phraseText(dayLeft(clock.secondsLeft))}
        />
      </div>
      {week ? (
        <TodayWeek week={week} questFragments={questFragments} />
      ) : questFragments && questFragments.max > 0 ? (
        <div className="today-sheet__weekly-head">
          <h4 className="today-sheet__label">{DAY_BANNER_WORDS.quest}</h4>
          <QuestFragmentsChip fragments={questFragments} />
        </div>
      ) : null}
      <DayGains gains={gains} />
      {onRecap && (
        <span className="today-sheet__recap">
          <HudButton kind="secondary" icon="arrow-right" onClick={onRecap}>
            {TODAY_WORDS.yesterdaysRecap}
          </HudButton>
        </span>
      )}
    </div>
  </HudSheet>
);

const QuestFragmentsChip = ({ fragments }: { fragments: QuestFragmentDrip }) => (
  <span data-today-quest-fragments="">
    <HudChip tone="gold" icons={["fragment"]}>
      {DAY_BANNER_WORDS.questFragmentDrip(fragments)}
    </HudChip>
  </span>
);

const TodayWeek = ({ week, questFragments }: { week: readonly WeekDay[]; questFragments?: QuestFragmentDrip }) => (
  <section data-today-week aria-label={OPENING_WORDS.week} className="today-sheet__weekly">
    <div className="today-sheet__weekly-head">
      <h4 className="today-sheet__label">{OPENING_WORDS.week}</h4>
      {questFragments && questFragments.max > 0 ? <QuestFragmentsChip fragments={questFragments} /> : null}
    </div>
    <span className="today-sheet__week">
      {week.map(({ day, quest, when, standing }) => (
        <span
          key={day}
          role="img"
          aria-label={OPENING_WORDS.weekDay(day, quest.name)}
          data-tip={OPENING_WORDS.weekDay(day, quest.name)}
          data-week-day={when}
          data-standing={standing}
          style={standingStyle(standing)}
          className="today-sheet__quest"
        >
          <Icon name={quest.icon} size={24} />
          <i>{day}</i>
        </span>
      ))}
    </span>
  </section>
);

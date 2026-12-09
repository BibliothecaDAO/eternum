import "./today-sheet.css";

import { formatAmount } from "@bibliothecadao/types";
import type { QuestFragmentDrip } from "@bibliothecadao/eternum";
import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudChip, HudMeter, HudSheet } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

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
    label={words.todayWord}
    title={
      day !== undefined && lastDay !== undefined
        ? words.dayOfSeason(formatAmount(day), formatAmount(lastDay))
        : `${words.day} ${formatAmount(day)}`
    }
    beside={
      <HudChip
        tone={STORE_TONES[clock.tone].meter}
        icons={["hourglass"]}
        tip={words.phraseText(words.dayLeft(clock.secondsLeft))}
      >
        {words.dayLeft(clock.secondsLeft).reading}
      </HudChip>
    }
    onClose={onClose}
  >
    <div data-today className="today-sheet">
      <div className="today-sheet__day">
        <p role="timer" className="today-sheet__clock">
          <span>{words.today.ends(clock.endsAt)}</span>
          <span>
            {words.tomorrowLasts(clock.tomorrowSeconds).words}{" "}
            <b>{words.tomorrowLasts(clock.tomorrowSeconds).reading}</b>
          </span>
        </p>
        <HudMeter
          share={dayElapsedShare(clock) ?? 0}
          tone={STORE_TONES[clock.tone].meter}
          label={words.phraseText(words.dayLeft(clock.secondsLeft))}
        />
      </div>
      {week ? (
        <TodayWeek week={week} questFragments={questFragments} />
      ) : questFragments && questFragments.max > 0 ? (
        <div className="today-sheet__weekly-head">
          <h4 className="today-sheet__label">{words.dayBanner.quest}</h4>
          <QuestFragmentsChip fragments={questFragments} />
        </div>
      ) : null}
      <DayGains gains={gains} />
      {onRecap && (
        <span className="today-sheet__recap">
          <HudButton kind="secondary" icon="arrow-right" onClick={onRecap}>
            {words.today.yesterdaysRecap}
          </HudButton>
        </span>
      )}
    </div>
  </HudSheet>
);

const QuestFragmentsChip = ({ fragments }: { fragments: QuestFragmentDrip }) => (
  <span data-today-quest-fragments="">
    <HudChip tone="gold" icons={["fragment"]}>
      {words.dayBanner.questFragmentDrip(fragments)}
    </HudChip>
  </span>
);

const TodayWeek = ({ week, questFragments }: { week: readonly WeekDay[]; questFragments?: QuestFragmentDrip }) => (
  <section data-today-week aria-label={words.opening.week} className="today-sheet__weekly">
    <div className="today-sheet__weekly-head">
      <h4 className="today-sheet__label">{words.opening.week}</h4>
      {questFragments && questFragments.max > 0 ? <QuestFragmentsChip fragments={questFragments} /> : null}
    </div>
    <span className="today-sheet__week">
      {week.map(({ day, quest, when, standing }) => (
        <span
          key={day}
          role="img"
          aria-label={words.opening.weekDay(day, quest.name)}
          data-tip={words.opening.weekDay(day, quest.name)}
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

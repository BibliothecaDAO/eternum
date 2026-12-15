import "./blitz-queue.css";

import { BLITZ_SEATS } from "@bibliothecadao/eternum";
import { formatClockTime, formatDuration, sharedWords, TROOP_TYPES } from "@bibliothecadao/types";

import { troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppDialog, AppGameCard } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { secondsOf, type BlitzQueue } from "./blitz-queue";

const seatTroop = (seat: number) => troopMeaning({ category: TROOP_TYPES[seat % TROOP_TYPES.length]!, tier: "T1" });

const Seats = ({ taken }: { taken: number }) => (
  <ol className="blitz-queue__seats" aria-label={words.blitzQueue.found(taken, BLITZ_SEATS)}>
    {Array.from({ length: BLITZ_SEATS }, (_, seat) => (
      <li key={seat} className="blitz-queue__seat" data-seat={seat < taken ? "taken" : "empty"}>
        {seat < taken ? <Icon name={seatTroop(seat)} size={56} /> : "?"}
      </li>
    ))}
  </ol>
);

const opensAtLine = (opensAt: string | null) =>
  words.blitzQueue.opensAt(formatClockTime(opensAt === null ? undefined : secondsOf(opensAt)));

export const BlitzQueueCard = ({ queue, onPlay }: { queue: BlitzQueue; onPlay: () => void }) => (
  <AppGameCard
    age="blitz"
    painting="blitz-spires"
    title={sharedWords.gameModeNames.blitz}
    facts={queue.window.open ? words.blitzQueue.openNow : opensAtLine(queue.window.opensAt)}
    verb={
      queue.window.open && (
        <AppButton kind="primary" icon="play" onClick={onPlay}>
          {words.blitzQueue.play}
        </AppButton>
      )
    }
  />
);

export const BlitzWaiting = ({
  place,
  now,
  onLeave,
}: {
  place: NonNullable<BlitzQueue["place"]>;
  now: number;
  onLeave: () => void;
}) => (
  <AppDialog
    title={words.blitzQueue.finding}
    actions={
      <AppButton kind="secondary" onClick={onLeave}>
        {words.blitzQueue.leave}
      </AppButton>
    }
  >
    <p className="blitz-queue__line">{words.blitzQueue.foundNear(place.found, BLITZ_SEATS)}</p>
    <Seats taken={place.found} />
    {place.botsAt === null ? (
      <p className="blitz-queue__line">{words.blitzQueue.waitingForPlayer}</p>
    ) : (
      <BotsClock joinedAt={secondsOf(place.joinedAt)} botsAt={secondsOf(place.botsAt)} now={now} />
    )}
  </AppDialog>
);

const BotsClock = ({ joinedAt, botsAt, now }: { joinedAt: number; botsAt: number; now: number }) => {
  const waited = Math.max(0, now - joinedAt);
  const span = Math.max(1, botsAt - joinedAt);
  return (
    <>
      <div className="blitz-queue__bar" role="progressbar" aria-valuenow={Math.min(waited, span)} aria-valuemax={span}>
        <i style={{ width: `${Math.min(100, (waited / span) * 100)}%` }} />
      </div>
      <p className="blitz-queue__time">
        <span>{words.blitzQueue.waiting(formatDuration(waited, { days: false }))}</span>
        <span>{words.blitzQueue.botsIn(formatDuration(Math.max(0, botsAt - now), { days: false }))}</span>
      </p>
    </>
  );
};

export const BlitzMatchFound = ({ match, now }: { match: NonNullable<BlitzQueue["match"]>; now: number }) => (
  <AppDialog title={words.blitzQueue.matchFound} actions={null}>
    <Seats taken={BLITZ_SEATS} />
    <p className="blitz-queue__line">
      {words.blitzQueue.startsIn(formatDuration(Math.max(0, secondsOf(match.startsAt) - now), { days: false }))}
    </p>
  </AppDialog>
);

export const BlitzNoMatch = ({ onClose }: { onClose: () => void }) => (
  <AppDialog
    title={words.blitzQueue.noMatch}
    actions={
      <AppButton kind="secondary" onClick={onClose}>
        {words.blitzQueue.close}
      </AppButton>
    }
  >
    <p className="blitz-queue__line">{words.blitzQueue.noMatchLine}</p>
  </AppDialog>
);

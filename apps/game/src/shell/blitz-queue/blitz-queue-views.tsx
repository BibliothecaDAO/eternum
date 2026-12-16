import "./blitz-queue.css";

import { BLITZ_SEATS } from "@bibliothecadao/eternum";
import { formatClockTime, sharedWords, TROOP_TYPES } from "@bibliothecadao/types";

import { troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppDialog, AppGameCard } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { secondsOf, type BlitzQueue } from "./blitz-queue";

const seatTroop = (seat: number) => troopMeaning({ category: TROOP_TYPES[seat % TROOP_TYPES.length]!, tier: "T1" });

const Seats = ({ taken }: { taken: number }) => (
  <ol className="blitz-queue__seats" aria-label={words.blitzQueue.finding(taken, BLITZ_SEATS)}>
    {Array.from({ length: BLITZ_SEATS }, (_, seat) => (
      <li key={seat} className="blitz-queue__seat" data-seat={seat < taken ? "taken" : "empty"}>
        {seat < taken ? <Icon name={seatTroop(seat)} size={56} /> : "?"}
      </li>
    ))}
  </ol>
);

const windowLine = ({ open, opensAt }: BlitzQueue["window"]): string | null => {
  if (open) return words.blitzQueue.openNow;
  return opensAt === null ? null : words.blitzQueue.opensAt(formatClockTime(secondsOf(opensAt)));
};

export const BlitzQueueCard = ({ queue, onPlay }: { queue: BlitzQueue; onPlay: () => void }) => {
  const line = windowLine(queue.window);
  if (line === null) return null;
  return (
    <AppGameCard
      age="blitz"
      painting="blitz-spires"
      title={sharedWords.gameModeNames.blitz}
      facts={line}
      verb={
        queue.window.open && (
          <AppButton kind="primary" icon="play" onClick={onPlay}>
            {words.blitzQueue.play}
          </AppButton>
        )
      }
    />
  );
};

export const BlitzWaiting = ({ place, onLeave }: { place: NonNullable<BlitzQueue["place"]>; onLeave: () => void }) => (
  <AppDialog
    title={words.blitzQueue.finding(place.found, BLITZ_SEATS)}
    actions={
      <AppButton kind="secondary" onClick={onLeave}>
        {words.blitzQueue.leave}
      </AppButton>
    }
  >
    <Seats taken={place.found} />
  </AppDialog>
);

export const BlitzMatchFound = () => (
  <AppDialog title={words.blitzQueue.matchFound} actions={null}>
    <Seats taken={BLITZ_SEATS} />
    <p className="blitz-queue__line">{words.blitzQueue.startsWhenAllIn}</p>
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
    <p className="blitz-queue__line">{words.blitzQueue.noMatchLine(BLITZ_SEATS)}</p>
  </AppDialog>
);

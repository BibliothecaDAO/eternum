import "@/ui/design-system/kit/app-sheet.css";

import type { BlitzQueue } from "@/shell/blitz-queue/blitz-queue";
import { BlitzMatchFound, BlitzNoMatch, BlitzQueueCard, BlitzWaiting } from "@/shell/blitz-queue/blitz-queue-views";

const NOW = 1_800_000_000;
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

const CLOSED: BlitzQueue = {
  window: { open: false, opensAt: iso(NOW + 3_600), closesAt: null },
  place: null,
  match: null,
};
const OPEN: BlitzQueue = { ...CLOSED, window: { open: true, opensAt: null, closesAt: iso(NOW + 7_200) } };
const WAITING = { joinedAt: iso(NOW - 102), found: 4, botsAt: iso(NOW + 78), noMatch: false };
const ALONE = { joinedAt: iso(NOW - 40), found: 1, botsAt: null, noMatch: false };
const MATCH = { chainId: "0x5245414c4d53", gameId: 7, startsAt: iso(NOW + 42) };

const noop = () => undefined;

const State = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <section data-blitz-queue-state={name} className="flex w-[384px] flex-col gap-3">
    <h2 className="text-sm text-kit-cream/70">{name}</h2>
    {children}
  </section>
);

export function BlitzQueueLab() {
  return (
    <main className="h-full overflow-auto bg-kit-ground p-6 text-kit-cream" data-blitz-queue-lab>
      <div className="flex flex-wrap items-start gap-8">
        <State name="closed">
          <BlitzQueueCard queue={CLOSED} onPlay={noop} />
        </State>
        <State name="open">
          <BlitzQueueCard queue={OPEN} onPlay={noop} />
        </State>
        <State name="waiting">
          <BlitzWaiting place={WAITING} now={NOW} onLeave={noop} />
        </State>
        <State name="alone">
          <BlitzWaiting place={ALONE} now={NOW} onLeave={noop} />
        </State>
        <State name="found">
          <BlitzMatchFound match={MATCH} now={NOW} />
        </State>
        <State name="no-match">
          <BlitzNoMatch onClose={noop} />
        </State>
      </div>
    </main>
  );
}
